use aes_gcm::aead::Aead;
use aes_gcm::{Aes256Gcm, Key, KeyInit, Nonce};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use ssh_key::rand_core::{OsRng, RngCore};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const SERVICE_NAME: &str = "com.neos.sshbox";
// Secrets saved before the identifier rename. Migrated into vault.enc on first read.
// ponytail: read-through kept forever; drop it once no pre-rename install is left.
const LEGACY_SERVICE_NAME: &str = "com.darien.sshbox";
// Single OS Keychain entry that unlocks vault.enc so ad-hoc signed updates prompt once instead
// of once per stored host/identity/key/proxy/API key.
const MASTER_KEY_ACCOUNT: &str = "vault:master-key";
const VAULT_MAGIC: &[u8; 4] = b"SBV1";
const KEY_LEN: usize = 32;
const NONCE_LEN: usize = 12;

struct VaultState {
    master_key: Option<[u8; KEY_LEN]>,
}

static VAULT_STATE: Mutex<VaultState> = Mutex::new(VaultState { master_key: None });

enum KeyRead {
    Found(String),
    NotFound,
}

trait KeyStore {
    fn is_available(&self) -> bool;
    fn get(&self, service: &str, account: &str) -> Result<KeyRead, String>;
    fn set(&self, service: &str, account: &str, secret: &str) -> Result<(), String>;
    fn delete(&self, service: &str, account: &str) -> Result<(), String>;
}

struct OsKeyStore;

impl KeyStore for OsKeyStore {
    fn is_available(&self) -> bool {
        keyring_entry(SERVICE_NAME, MASTER_KEY_ACCOUNT).is_some()
    }

    fn get(&self, service: &str, account: &str) -> Result<KeyRead, String> {
        let Some(entry) = keyring_entry(service, account) else {
            return Err("OS keychain is unavailable".to_string());
        };
        match entry.get_password() {
            Ok(pw) => Ok(KeyRead::Found(pw)),
            Err(keyring::Error::NoEntry) => Ok(KeyRead::NotFound),
            Err(e) => Err(format!("OS keychain read failed: {e}")),
        }
    }

    fn set(&self, service: &str, account: &str, secret: &str) -> Result<(), String> {
        let Some(entry) = keyring_entry(service, account) else {
            return Err("OS keychain is unavailable".to_string());
        };
        entry
            .set_password(secret)
            .map_err(|e| format!("OS keychain write failed: {e}"))
    }

    fn delete(&self, service: &str, account: &str) -> Result<(), String> {
        let Some(entry) = keyring_entry(service, account) else {
            return Ok(());
        };
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("OS keychain delete failed: {e}")),
        }
    }
}

fn encrypted_vault_path(dir: &Path) -> PathBuf {
    dir.join("vault.enc")
}

fn fallback_vault_path(dir: &Path) -> PathBuf {
    dir.join("vault.json")
}

fn read_fallback_map(dir: &Path) -> BTreeMap<String, String> {
    let path = fallback_vault_path(dir);
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<BTreeMap<String, String>>(&raw).ok())
        .unwrap_or_default()
}

fn write_fallback_map(dir: &Path, map: &BTreeMap<String, String>) -> Result<(), String> {
    let path = fallback_vault_path(dir);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(map).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

fn read_fallback_secret(dir: &Path, host_id: &str) -> Option<String> {
    let map = read_fallback_map(dir);
    let encoded = map.get(host_id)?;
    let bytes = BASE64.decode(encoded).ok()?;
    String::from_utf8(bytes).ok()
}

fn delete_fallback_entry(dir: &Path, host_id: &str) {
    let mut map = read_fallback_map(dir);
    if map.remove(host_id).is_some() {
        if map.is_empty() {
            let _ = std::fs::remove_file(fallback_vault_path(dir));
        } else {
            let _ = write_fallback_map(dir, &map);
        }
    }
}

#[cfg(unix)]
fn write_private_file(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

    let parent = path
        .parent()
        .ok_or_else(|| "Vault path has no parent directory".to_string())?;
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("vault.enc");
    let tmp_path = parent.join(format!("{file_name}.tmp.{}", std::process::id()));

    let write_res = (|| -> Result<(), String> {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&tmp_path)
            .map_err(|e| e.to_string())?;
        file.set_permissions(std::fs::Permissions::from_mode(0o600))
            .map_err(|e| e.to_string())?;
        file.write_all(bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        std::fs::rename(&tmp_path, path).map_err(|e| e.to_string())?;
        Ok(())
    })();

    if write_res.is_err() {
        let _ = std::fs::remove_file(&tmp_path);
    }
    write_res
}

fn read_encrypted_map(path: &Path, key: &[u8; KEY_LEN]) -> Result<BTreeMap<String, String>, String> {
    let raw = std::fs::read(path).map_err(|e| format!("Failed to read vault.enc: {e}"))?;
    let header_len = VAULT_MAGIC.len() + NONCE_LEN;
    if raw.len() <= header_len || &raw[..VAULT_MAGIC.len()] != VAULT_MAGIC {
        return Err("Encrypted vault file is corrupted or has an unknown format".to_string());
    }
    let nonce = Nonce::from_slice(&raw[VAULT_MAGIC.len()..header_len]);
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let plaintext = cipher
        .decrypt(nonce, &raw[header_len..])
        .map_err(|_| "Failed to decrypt vault.enc with OS Keychain master key".to_string())?;
    serde_json::from_slice::<BTreeMap<String, String>>(&plaintext)
        .map_err(|e| format!("Encrypted vault payload is invalid JSON: {e}"))
}

fn write_encrypted_map(
    path: &Path,
    key: &[u8; KEY_LEN],
    map: &BTreeMap<String, String>,
) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let plaintext = serde_json::to_vec(map).map_err(|e| e.to_string())?;
    let mut nonce_bytes = [0u8; NONCE_LEN];
    OsRng.fill_bytes(&mut nonce_bytes);
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce_bytes), plaintext.as_slice())
        .map_err(|_| "Failed to encrypt vault payload".to_string())?;

    let mut out = Vec::with_capacity(VAULT_MAGIC.len() + NONCE_LEN + ciphertext.len());
    out.extend_from_slice(VAULT_MAGIC);
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);

    #[cfg(unix)]
    {
        write_private_file(path, &out)
    }
    #[cfg(not(unix))]
    {
        std::fs::write(path, &out).map_err(|e| e.to_string())
    }
}

fn load_or_create_master_key(
    store: &dyn KeyStore,
    state: &mut VaultState,
    allow_create: bool,
    vault_exists: bool,
) -> Result<[u8; KEY_LEN], String> {
    if let Some(key) = state.master_key {
        return Ok(key);
    }
    match store.get(SERVICE_NAME, MASTER_KEY_ACCOUNT)? {
        KeyRead::Found(encoded) => {
            let bytes = BASE64
                .decode(encoded.trim())
                .map_err(|e| format!("Vault master key in OS Keychain is invalid base64: {e}"))?;
            let key: [u8; KEY_LEN] = bytes.try_into().map_err(|_| {
                "Vault master key in OS Keychain has unexpected length".to_string()
            })?;
            state.master_key = Some(key);
            Ok(key)
        }
        KeyRead::NotFound => {
            if vault_exists {
                return Err(
                    "Vault master key is missing from OS Keychain; refusing to overwrite existing vault.enc"
                        .to_string(),
                );
            }
            if !allow_create {
                return Err("Vault master key is not initialized".to_string());
            }
            let mut key = [0u8; KEY_LEN];
            OsRng.fill_bytes(&mut key);
            let encoded = BASE64.encode(key);
            store.set(SERVICE_NAME, MASTER_KEY_ACCOUNT, &encoded)?;
            state.master_key = Some(key);
            Ok(key)
        }
    }
}

fn read_legacy_secret(
    store: &dyn KeyStore,
    dir: &Path,
    host_id: &str,
) -> Result<Option<String>, String> {
    if let KeyRead::Found(pw) = store.get(SERVICE_NAME, host_id)? {
        return Ok(Some(pw));
    }
    if let KeyRead::Found(pw) = store.get(LEGACY_SERVICE_NAME, host_id)? {
        return Ok(Some(pw));
    }
    Ok(read_fallback_secret(dir, host_id))
}

fn cleanup_legacy_secret(store: &dyn KeyStore, dir: &Path, host_id: &str) {
    let _ = store.delete(SERVICE_NAME, host_id);
    let _ = store.delete(LEGACY_SERVICE_NAME, host_id);
    delete_fallback_entry(dir, host_id);
}

// keyring falls back to its in-memory mock store on targets without a native backend
// (Android, featureless Linux): writes "succeed" but are gone on restart, so treat it as absent.
fn keyring_entry(service: &str, host_id: &str) -> Option<keyring::Entry> {
    let entry = keyring::Entry::new(service, host_id).ok()?;
    if entry
        .get_credential()
        .downcast_ref::<keyring::mock::MockCredential>()
        .is_some()
    {
        return None;
    }
    Some(entry)
}

fn set_secret_with(
    store: &dyn KeyStore,
    state: &mut VaultState,
    dir: &Path,
    host_id: &str,
    secret: &str,
) -> Result<(), String> {
    if !store.is_available() {
        let mut map = read_fallback_map(dir);
        map.insert(host_id.to_string(), BASE64.encode(secret.as_bytes()));
        return write_fallback_map(dir, &map);
    }
    if host_id == MASTER_KEY_ACCOUNT {
        return Err("Reserved vault key".to_string());
    }

    let enc_path = encrypted_vault_path(dir);
    let vault_exists = enc_path.exists();
    let key = load_or_create_master_key(store, state, true, vault_exists)?;
    let mut map = if vault_exists {
        read_encrypted_map(&enc_path, &key)?
    } else {
        BTreeMap::new()
    };
    map.insert(host_id.to_string(), secret.to_string());
    write_encrypted_map(&enc_path, &key, &map)?;
    cleanup_legacy_secret(store, dir, host_id);
    Ok(())
}

fn get_secret_with(
    store: &dyn KeyStore,
    state: &mut VaultState,
    dir: &Path,
    host_id: &str,
) -> Result<Option<String>, String> {
    if !store.is_available() {
        return Ok(read_fallback_secret(dir, host_id));
    }
    if host_id == MASTER_KEY_ACCOUNT {
        return Ok(None);
    }

    let enc_path = encrypted_vault_path(dir);
    if enc_path.exists() {
        let key = load_or_create_master_key(store, state, false, true)?;
        let mut map = read_encrypted_map(&enc_path, &key)?;
        if let Some(val) = map.get(host_id) {
            return Ok(Some(val.clone()));
        }
        if let Some(pw) = read_legacy_secret(store, dir, host_id)? {
            map.insert(host_id.to_string(), pw.clone());
            write_encrypted_map(&enc_path, &key, &map)?;
            cleanup_legacy_secret(store, dir, host_id);
            return Ok(Some(pw));
        }
        return Ok(None);
    }

    if let Some(pw) = read_legacy_secret(store, dir, host_id)? {
        let key = load_or_create_master_key(store, state, true, false)?;
        let mut map = BTreeMap::new();
        map.insert(host_id.to_string(), pw.clone());
        write_encrypted_map(&enc_path, &key, &map)?;
        cleanup_legacy_secret(store, dir, host_id);
        return Ok(Some(pw));
    }
    Ok(None)
}

fn delete_secret_with(
    store: &dyn KeyStore,
    state: &mut VaultState,
    dir: &Path,
    host_id: &str,
) -> Result<(), String> {
    if !store.is_available() {
        let mut map = read_fallback_map(dir);
        if map.remove(host_id).is_some() {
            let _ = write_fallback_map(dir, &map);
        }
        return Ok(());
    }
    if host_id == MASTER_KEY_ACCOUNT {
        return Ok(());
    }

    let enc_path = encrypted_vault_path(dir);
    if enc_path.exists() {
        let key = load_or_create_master_key(store, state, false, true)?;
        let mut map = read_encrypted_map(&enc_path, &key)?;
        if map.remove(host_id).is_some() {
            write_encrypted_map(&enc_path, &key, &map)?;
        }
    }
    cleanup_legacy_secret(store, dir, host_id);
    Ok(())
}

pub fn set_host_secret(host_id: &str, secret: &str) -> Result<(), String> {
    let mut state = VAULT_STATE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = crate::host_store::app_config_dir();
    set_secret_with(&OsKeyStore, &mut state, &dir, host_id, secret)
}

pub fn get_host_secret(host_id: &str) -> Result<Option<String>, String> {
    let mut state = VAULT_STATE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = crate::host_store::app_config_dir();
    get_secret_with(&OsKeyStore, &mut state, &dir, host_id)
}

pub fn delete_host_secret(host_id: &str) -> Result<(), String> {
    let mut state = VAULT_STATE.lock().unwrap_or_else(|e| e.into_inner());
    let dir = crate::host_store::app_config_dir();
    delete_secret_with(&OsKeyStore, &mut state, &dir, host_id)
}

pub fn set_secret(host_id: &str, secret: &str) -> Result<(), String> {
    set_host_secret(host_id, secret)
}

pub fn get_secret(host_id: &str) -> Result<Option<String>, String> {
    get_host_secret(host_id)
}

pub fn delete_secret(host_id: &str) -> Result<(), String> {
    delete_host_secret(host_id)
}

// Every test shares one vault file (the app dir is set once per process): hold this while using it.
#[cfg(test)]
pub(crate) static TEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[derive(Default)]
    struct InMemoryKeyStore {
        entries: RefCell<BTreeMap<(String, String), String>>,
        get_calls: RefCell<Vec<(String, String)>>,
        fail_reads: RefCell<bool>,
    }

    impl InMemoryKeyStore {
        fn seed(&self, service: &str, account: &str, value: &str) {
            self.entries
                .borrow_mut()
                .insert((service.to_string(), account.to_string()), value.to_string());
        }

        fn reset_calls(&self) {
            self.get_calls.borrow_mut().clear();
        }
    }

    impl KeyStore for InMemoryKeyStore {
        fn is_available(&self) -> bool {
            true
        }

        fn get(&self, service: &str, account: &str) -> Result<KeyRead, String> {
            self.get_calls
                .borrow_mut()
                .push((service.to_string(), account.to_string()));
            if *self.fail_reads.borrow() {
                return Err("OS keychain read failed: user denied".to_string());
            }
            match self
                .entries
                .borrow()
                .get(&(service.to_string(), account.to_string()))
            {
                Some(v) => Ok(KeyRead::Found(v.clone())),
                None => Ok(KeyRead::NotFound),
            }
        }

        fn set(&self, service: &str, account: &str, secret: &str) -> Result<(), String> {
            self.entries
                .borrow_mut()
                .insert((service.to_string(), account.to_string()), secret.to_string());
            Ok(())
        }

        fn delete(&self, service: &str, account: &str) -> Result<(), String> {
            self.entries
                .borrow_mut()
                .remove(&(service.to_string(), account.to_string()));
            Ok(())
        }
    }

    fn temp_vault_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ssh-box-vault-{label}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    // Android (and Linux) builds of keyring 3 without platform features fall back to the
    // in-memory mock store: set_password returns Ok but nothing outlives the Entry.
    // A saved password must still be readable from a fresh Entry, i.e. after an app restart.
    #[test]
    fn secrets_survive_restart_when_keyring_store_is_mock() {
        let _vault = TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        keyring::set_default_credential_builder(keyring::mock::default_credential_builder());
        crate::host_store::set_app_data_dir(temp_vault_dir("mock"));

        set_host_secret("host:android", "s3cret").unwrap();
        assert_eq!(get_host_secret("host:android").unwrap().as_deref(), Some("s3cret"));

        delete_host_secret("host:android").unwrap();
        assert_eq!(get_host_secret("host:android").unwrap(), None);
    }

    #[test]
    fn single_master_key_encrypts_many_secrets_and_prompts_once_after_restart() {
        let dir = temp_vault_dir("envelope");
        let store = InMemoryKeyStore::default();
        let mut state = VaultState { master_key: None };

        let samples = [
            ("custom:host-1", "host-password-alpha"),
            ("identity:id-1", "identity-password-beta"),
            ("sshkey:key-1", "sshkey-passphrase-gamma"),
            ("proxy:proxy-1", "proxy-password-delta"),
            ("ai:apikey:openai", "sk-secret-epsilon"),
        ];
        for (k, v) in samples {
            set_secret_with(&store, &mut state, &dir, k, v).unwrap();
        }

        let enc_path = encrypted_vault_path(&dir);
        let raw = std::fs::read(&enc_path).unwrap();
        assert!(raw.starts_with(VAULT_MAGIC));
        for (_, v) in samples {
            assert!(
                !raw.windows(v.len()).any(|w| w == v.as_bytes()),
                "vault.enc must not contain plaintext secret"
            );
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&enc_path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }

        // Only a single master key entry may exist in the OS Keychain.
        assert_eq!(store.entries.borrow().len(), 1);
        assert!(store
            .entries
            .borrow()
            .contains_key(&(SERVICE_NAME.to_string(), MASTER_KEY_ACCOUNT.to_string())));

        // Simulate an app restart/update by clearing the in-memory master key cache.
        state.master_key = None;
        store.reset_calls();

        for (k, expected) in samples {
            assert_eq!(
                get_secret_with(&store, &mut state, &dir, k)
                    .unwrap()
                    .as_deref(),
                Some(expected)
            );
        }
        assert_eq!(
            *store.get_calls.borrow(),
            vec![(SERVICE_NAME.to_string(), MASTER_KEY_ACCOUNT.to_string())]
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_legacy_keychain_and_fallback_json_into_encrypted_vault() {
        let dir = temp_vault_dir("migrate");
        let store = InMemoryKeyStore::default();
        let mut state = VaultState { master_key: None };

        store.seed(SERVICE_NAME, "custom:current", "pw-current");
        store.seed(LEGACY_SERVICE_NAME, "identity:legacy", "pw-legacy");
        let mut fallback = BTreeMap::new();
        fallback.insert("proxy:json".to_string(), BASE64.encode("pw-json".as_bytes()));
        write_fallback_map(&dir, &fallback).unwrap();

        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "custom:current")
                .unwrap()
                .as_deref(),
            Some("pw-current")
        );
        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "identity:legacy")
                .unwrap()
                .as_deref(),
            Some("pw-legacy")
        );
        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "proxy:json")
                .unwrap()
                .as_deref(),
            Some("pw-json")
        );

        // Old per-secret Keychain entries and empty vault.json must be cleaned up.
        assert_eq!(store.entries.borrow().len(), 1);
        assert!(store
            .entries
            .borrow()
            .contains_key(&(SERVICE_NAME.to_string(), MASTER_KEY_ACCOUNT.to_string())));
        assert!(!fallback_vault_path(&dir).exists());

        // Subsequent restart reads all 3 secrets with a single Keychain master-key lookup.
        state.master_key = None;
        store.reset_calls();
        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "custom:current")
                .unwrap()
                .as_deref(),
            Some("pw-current")
        );
        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "identity:legacy")
                .unwrap()
                .as_deref(),
            Some("pw-legacy")
        );
        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "proxy:json")
                .unwrap()
                .as_deref(),
            Some("pw-json")
        );
        assert_eq!(
            *store.get_calls.borrow(),
            vec![(SERVICE_NAME.to_string(), MASTER_KEY_ACCOUNT.to_string())]
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_to_overwrite_existing_vault_when_master_key_denied_or_missing() {
        let dir = temp_vault_dir("deny");
        let store = InMemoryKeyStore::default();
        let mut state = VaultState { master_key: None };

        set_secret_with(&store, &mut state, &dir, "custom:h1", "original-secret").unwrap();
        let enc_path = encrypted_vault_path(&dir);
        let original_bytes = std::fs::read(&enc_path).unwrap();

        // User clicked Deny on Keychain dialog after restart.
        state.master_key = None;
        *store.fail_reads.borrow_mut() = true;
        assert!(get_secret_with(&store, &mut state, &dir, "custom:h1").is_err());
        assert!(set_secret_with(&store, &mut state, &dir, "custom:h2", "new-secret").is_err());
        assert_eq!(std::fs::read(&enc_path).unwrap(), original_bytes);
        assert!(!fallback_vault_path(&dir).exists());

        // Master key entry was removed from Keychain while vault.enc still exists.
        *store.fail_reads.borrow_mut() = false;
        store
            .entries
            .borrow_mut()
            .remove(&(SERVICE_NAME.to_string(), MASTER_KEY_ACCOUNT.to_string()));
        assert!(get_secret_with(&store, &mut state, &dir, "custom:h1").is_err());
        assert!(set_secret_with(&store, &mut state, &dir, "custom:h2", "new-secret").is_err());
        assert_eq!(std::fs::read(&enc_path).unwrap(), original_bytes);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_removes_secret_from_encrypted_vault_and_legacy_keychain() {
        let dir = temp_vault_dir("delete");
        let store = InMemoryKeyStore::default();
        let mut state = VaultState { master_key: None };

        set_secret_with(&store, &mut state, &dir, "custom:h1", "vault-pw").unwrap();
        store.seed(SERVICE_NAME, "custom:h1", "stale-current-pw");
        store.seed(LEGACY_SERVICE_NAME, "custom:h1", "stale-legacy-pw");

        delete_secret_with(&store, &mut state, &dir, "custom:h1").unwrap();
        assert_eq!(
            get_secret_with(&store, &mut state, &dir, "custom:h1").unwrap(),
            None
        );

        let _ = std::fs::remove_dir_all(&dir);
    }
}
