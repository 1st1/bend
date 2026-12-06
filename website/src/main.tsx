import { createRoot } from "react-dom/client";
import { Playground } from "./playground/Playground";
import { ReferenceScene } from "./playground/ReferenceScene";
import {lazy,Suspense} from "react";
const Desktop=lazy(()=>import("./bend/Desktop").then(m=>({default:m.Desktop})));
const Guest=lazy(()=>import("./bend/Desktop").then(m=>({default:m.Guest})));
const params=new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(
  params.has("app") ? <Suspense><Desktop/></Suspense> : params.has("app-window") ? <Suspense><Guest id={params.get("app-window")!}/></Suspense> : params.has("reference") ? (
    <ReferenceScene />
  ) : (
    <Playground />
  ),
);
