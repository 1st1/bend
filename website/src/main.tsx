import { createRoot } from "react-dom/client";
import { Playground } from "./playground/Playground";
import { ReferenceScene } from "./playground/ReferenceScene";
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).has("reference") ? (
    <ReferenceScene />
  ) : (
    <Playground />
  ),
);
