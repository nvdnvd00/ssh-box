import { renderToString } from "react-dom/server";
import App from "./App";
import { CONTENT, type Lang } from "./content";

export function render(lang: Lang = "en") {
  return renderToString(<App initialLang={lang} />);
}

export { CONTENT };
