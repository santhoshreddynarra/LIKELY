import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installGlobalClientErrorHandlers } from "@/lib/errorTracker";
import App from "./App";
import "./index.css";

installGlobalClientErrorHandlers();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
