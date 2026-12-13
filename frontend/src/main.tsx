import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

const isGallery = new URLSearchParams(window.location.search).has("gallery");
const GalleryApp = isGallery ? React.lazy(() => import("./gallery/GalleryApp")) : null;

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {GalleryApp ? (
      <Suspense fallback={null}>
        <GalleryApp />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);
