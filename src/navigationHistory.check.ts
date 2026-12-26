// Self-check for unified navigation history. Run: node src/navigationHistory.check.ts
import {
  createNavHistory,
  getContextualReturnTarget,
  goBackNav,
  goForwardNav,
  isSameNavLocation,
  peekBackNav,
  peekForwardNav,
  pushNav,
  replaceCurrentNav,
  type NavLocation,
} from "./utils/navigationHistory.ts";

function check(cond: boolean, why: string): void {
  if (!cond) throw new Error(`FAIL: ${why}`);
}

// 1. Push dedupes identical locations, caps past, and clears future on new branch
let h = createNavHistory({ view: "dashboard", hostId: null });
const sameRef = pushNav(h, { view: "dashboard", hostId: null }, "sidebar");
check(sameRef === h, "pushing the exact current location must be a no-op");

h = pushNav(h, { view: "resources", subTab: "machines" }, "sidebar");
h = pushNav(h, { view: "dashboard", hostId: "h1", tab: "security" }, "jump");
h = goBackNav(h);
check(
  isSameNavLocation(h.current.location, { view: "resources", subTab: "machines" }),
  "going back from a jump must return to machines",
);
check(h.future.length === 1, "going back must keep the departed jump in future");
h = pushNav(h, { view: "resources", subTab: "sftp", hostId: "h1" }, "jump");
check(h.future.length === 0, "pushing a new branch must clear future");

check(
  isSameNavLocation({ view: "dashboard", hostId: "h1" }, { view: "dashboard", hostId: "h1", tab: "monitor" }),
  "omitted dashboard tab must equal monitor tab",
);
check(
  !isSameNavLocation(
    { view: "dashboard", hostId: "h1", tab: "security" },
    { view: "dashboard", hostId: "h1", tab: "packages" },
  ),
  "security and packages dashboard tabs must be distinct locations",
);
check(
  !isSameNavLocation(
    { view: "dashboard", hostId: "h1", tab: "docker" },
    { view: "dashboard", hostId: "h1", tab: "monitor" },
  ) &&
    !isSameNavLocation(
      { view: "dashboard", hostId: "h1", tab: "docker" },
      { view: "dashboard", hostId: "h1", tab: "security" },
    ),
  "docker dashboard tab must be distinct from monitor and security tabs",
);

let capped = createNavHistory({ view: "dashboard", hostId: null });
for (let i = 1; i <= 10; i++) {
  capped = pushNav(capped, { view: "terminal", tabId: `t${i}` }, "tab", 4);
}
check(capped.past.length === 4, "past stack must respect maxPast cap");
check(
  isSameNavLocation(capped.past[0].location, { view: "terminal", tabId: "t6" }),
  "capping past must drop the oldest entries first",
);

// 2. Multi-step chain: Machines -> Monitor -> Security -> Settings
let chain = createNavHistory({ view: "dashboard", hostId: null });
chain = pushNav(chain, { view: "resources", subTab: "machines" }, "sidebar");
chain = pushNav(chain, { view: "dashboard", hostId: "prod-1" }, "jump");
chain = pushNav(chain, { view: "dashboard", hostId: "prod-1", tab: "security" }, "jump");
chain = pushNav(chain, { view: "settings", section: "general" }, "sidebar");

chain = goBackNav(chain);
check(
  isSameNavLocation(chain.current.location, { view: "dashboard", hostId: "prod-1", tab: "security" }),
  "first back returns to Security tab",
);
chain = goBackNav(chain);
check(
  isSameNavLocation(chain.current.location, { view: "dashboard", hostId: "prod-1" }),
  "second back returns to Monitor Detail",
);
chain = goBackNav(chain);
check(
  isSameNavLocation(chain.current.location, { view: "resources", subTab: "machines" }),
  "third back returns to Machines",
);
chain = goForwardNav(chain);
chain = goForwardNav(chain);
check(
  isSameNavLocation(chain.current.location, { view: "dashboard", hostId: "prod-1", tab: "security" }),
  "forward traversal must retrace Monitor Detail then Security tab",
);

// 3. Stale entries (closed terminal tab / deleted host) are skipped safely
const liveTabs = new Set(["tab-live"]);
const liveHosts = new Set(["host-live"]);
const isValid = (loc: NavLocation): boolean => {
  if (loc.view === "terminal") return liveTabs.has(loc.tabId);
  if (loc.view === "dashboard") return loc.hostId === null || liveHosts.has(loc.hostId);
  return true;
};

let stale = createNavHistory({ view: "resources", subTab: "machines" });
stale = pushNav(stale, { view: "terminal", tabId: "tab-closed" }, "jump");
stale = pushNav(stale, { view: "dashboard", hostId: "host-deleted" }, "jump");
stale = pushNav(stale, { view: "dashboard", hostId: "host-live", tab: "packages" }, "jump");

const peeked = peekBackNav(stale, isValid);
check(
  peeked !== null && isSameNavLocation(peeked.location, { view: "resources", subTab: "machines" }),
  "peekBackNav must skip deleted hosts and closed terminal tabs",
);
stale = goBackNav(stale, isValid);
check(
  isSameNavLocation(stale.current.location, { view: "resources", subTab: "machines" }),
  "goBackNav must jump directly over stale entries to machines",
);

// Closed current terminal tab must not pollute future when going back
let closedCur = createNavHistory({ view: "resources", subTab: "machines" });
closedCur = pushNav(closedCur, { view: "terminal", tabId: "tab-closed" }, "jump");
closedCur = goBackNav(closedCur, isValid);
check(
  peekForwardNav(closedCur, isValid) === null && closedCur.future.length === 0,
  "a dead current tab must not be pushed onto future",
);

// 4. replaceCurrentNav preserves via and past so switching tab/host inside Machine Detail keeps ← Machines
let vps = createNavHistory({ view: "resources", subTab: "machines" });
vps = pushNav(vps, { view: "dashboard", hostId: "h1", tab: "security" }, "jump");
vps = replaceCurrentNav(vps, { view: "dashboard", hostId: "h1", tab: "docker" });
vps = replaceCurrentNav(vps, { view: "dashboard", hostId: "h1", tab: "packages" });
vps = replaceCurrentNav(vps, { view: "dashboard", hostId: "h2", tab: "packages" });
check(vps.current.via === "jump", "replaceCurrentNav must preserve via when omitted");
check(vps.past.length === 1, "replaceCurrentNav must not alter past");
const retAfterHostSwitch = getContextualReturnTarget(vps);
check(
  retAfterHostSwitch !== null &&
    isSameNavLocation(retAfterHostSwitch.location, { view: "resources", subTab: "machines" }),
  "switching tab and host inside Machine Detail must keep the contextual return pill pointing to Machines",
);

// 5. Contextual return pill visibility rules
let viaTest = createNavHistory({ view: "resources", subTab: "machines" });
viaTest = pushNav(viaTest, { view: "dashboard", hostId: "h1", tab: "security" }, "sidebar");
check(
  getContextualReturnTarget(viaTest) === null,
  "sidebar navigation must not show a contextual return pill",
);
viaTest = pushNav(viaTest, { view: "terminal", tabId: "t1" }, "tab");
check(
  getContextualReturnTarget(viaTest) === null,
  "tab click navigation must not show a contextual return pill",
);
viaTest = pushNav(viaTest, { view: "resources", subTab: "sftp", hostId: "h1" }, "palette");
check(
  getContextualReturnTarget(viaTest) !== null,
  "palette jumps must show a contextual return pill",
);
viaTest = pushNav(viaTest, { view: "resources", subTab: "sftp", hostId: "h2" }, "jump");
check(
  getContextualReturnTarget(viaTest) === null,
  "jumping to the same resource sub-tab must suppress the redundant return pill",
);

// 6. Workspace switch reset starts clean
const reset = createNavHistory({ view: "dashboard", hostId: null });
check(
  reset.past.length === 0 && reset.future.length === 0 && getContextualReturnTarget(reset) === null,
  "resetting history on workspace switch must clear past, future, and return pill",
);

console.log("navigationHistory: all checks passed");
