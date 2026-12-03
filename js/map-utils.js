/**
 * Leaflet + OpenStreetMap + Esri High-Resolution Satellite & Hybrid Helpers.
 * Centered on Karnataka (Shivamogga default) with zoom up to 19 to show individual houses,
 * plus direct Street View panorama links for pinned coordinates.
 */
(function (global) {
  "use strict";

  const DEFAULT_CENTER = [13.9299, 75.5681]; // Shivamogga, Karnataka

  function isLeafletReady() {
    return typeof global.L !== "undefined";
  }

  function buildStreetViewUrl(lat, lng) {
    return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(
      lat
    )},${encodeURIComponent(lng)}`;
  }

  function buildSatelliteMapsUrl(lat, lng) {
    return `https://www.google.com/maps/@${encodeURIComponent(lat)},${encodeURIComponent(
      lng
    )},19z/data=!3m1!1e3`;
  }

  function createLayerSet() {
    const L = global.L;
    const street = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    });

    const satelliteBase = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
        maxZoom: 19,
        maxNativeZoom: 18,
      }
    );

    const hybridSat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
        maxZoom: 19,
        maxNativeZoom: 18,
      }
    );
    const hybridRoads = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        maxNativeZoom: 18,
      }
    );
    const hybridLabels = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 19,
        maxNativeZoom: 18,
      }
    );

    const hybrid = L.layerGroup([hybridSat, hybridRoads, hybridLabels]);

    return { street, satellite: satelliteBase, hybrid };
  }

  function attachLayerBar(map, mapContainerEl, initialMode = "hybrid") {
    const layers = createLayerSet();
    let activeMode = initialMode in layers ? initialMode : "hybrid";
    layers[activeMode].addTo(map);

    const existingBar = mapContainerEl.previousElementSibling;
    const hasOwnBar = existingBar && existingBar.classList.contains("map-layer-bar");
    const bar = hasOwnBar ? existingBar : document.createElement("div");

    if (!hasOwnBar) {
      bar.className = "map-layer-bar";
      mapContainerEl.parentNode.insertBefore(bar, mapContainerEl);
    }

    bar.innerHTML = `
      <div class="map-mode-group" role="group" aria-label="Map View Mode">
        <button type="button" class="map-mode-btn ${activeMode === "street" ? "active" : ""}" data-mode="street">Street Map</button>
        <button type="button" class="map-mode-btn ${activeMode === "satellite" ? "active" : ""}" data-mode="satellite">Satellite (Houses)</button>
        <button type="button" class="map-mode-btn ${activeMode === "hybrid" ? "active" : ""}" data-mode="hybrid">Satellite + Labels</button>
      </div>
      <span class="text-sm text-muted">Zoom in to inspect roads &amp; individual houses</span>
    `;

    bar.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.getAttribute("data-mode");
        if (nextMode === activeMode || !(nextMode in layers)) return;
        map.removeLayer(layers[activeMode]);
        layers[nextMode].addTo(map);
        activeMode = nextMode;
        bar.querySelectorAll("[data-mode]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-mode") === activeMode);
        });
      });
    });

    return {
      setMode(mode) {
        if (!(mode in layers) || mode === activeMode) return;
        map.removeLayer(layers[activeMode]);
        layers[mode].addTo(map);
        activeMode = mode;
        bar.querySelectorAll("[data-mode]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-mode") === activeMode);
        });
      },
    };
  }

  function renderOfflineFallback(containerEl, lat, lng, label) {
    const hasCoords = typeof lat === "number" && typeof lng === "number";
    const coordsText = hasCoords
      ? `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      : "No GPS coordinates attached";
    const links = hasCoords
      ? `<div style="display:flex;gap:0.5rem;flex-wrap:wrap;justify-content:center;">
           <a href="${buildStreetViewUrl(lat, lng)}" target="_blank" rel="noopener noreferrer" class="btn btn-teal btn-sm">Open Street View</a>
           <a href="${buildSatelliteMapsUrl(lat, lng)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open Satellite View</a>
         </div>`
      : "";

    containerEl.innerHTML = `
      <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1.25rem;text-align:center;color:var(--text-secondary);background:#f1f5f9;">
        <strong>Map Preview (${global.CivicAuth.escapeHtml(label || "Location")})</strong>
        <p style="margin:0.4rem 0 0.75rem;font-size:0.86rem;">${global.CivicAuth.escapeHtml(coordsText)}</p>
        ${links}
      </div>
    `;
  }

  function createPickerMap(containerId, initialLat, initialLng, onSelectCoords) {
    const el = document.getElementById(containerId);
    if (!el) return null;

    if (!isLeafletReady()) {
      renderOfflineFallback(el, initialLat, initialLng, "Karnataka Interactive Map");
      return {
        setCoordinates(lat, lng) {
          renderOfflineFallback(el, lat, lng, "Selected Coordinates");
        },
      };
    }

    const startLat = typeof initialLat === "number" ? initialLat : DEFAULT_CENTER[0];
    const startLng = typeof initialLng === "number" ? initialLng : DEFAULT_CENTER[1];
    const startZoom = typeof initialLat === "number" ? 17 : 8;

    const map = global.L.map(containerId, { maxZoom: 19 }).setView(
      [startLat, startLng],
      startZoom
    );
    attachLayerBar(map, el, "hybrid");

    let marker = null;
    if (typeof initialLat === "number" && typeof initialLng === "number") {
      marker = global.L.marker([initialLat, initialLng], { draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        if (onSelectCoords) onSelectCoords(pos.lat, pos.lng);
      });
    }

    function placeMarker(lat, lng, pan = true, zoomLevel = 18) {
      if (!marker) {
        marker = global.L.marker([lat, lng], { draggable: true }).addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          if (onSelectCoords) onSelectCoords(pos.lat, pos.lng);
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      if (pan) {
        map.setView([lat, lng], zoomLevel);
      }
    }

    map.on("click", (e) => {
      placeMarker(e.latlng.lat, e.latlng.lng, false);
      if (onSelectCoords) onSelectCoords(e.latlng.lat, e.latlng.lng);
    });

    return {
      map,
      setCoordinates(lat, lng, zoomLevel = 18) {
        placeMarker(lat, lng, true, zoomLevel);
      },
      clearMarker() {
        if (marker) {
          map.removeLayer(marker);
          marker = null;
        }
        map.setView(DEFAULT_CENTER, 8);
      },
    };
  }

  function renderSingleComplaintMap(containerId, lat, lng, title, address) {
    const el = document.getElementById(containerId);
    if (!el) return;

    if (typeof lat !== "number" || typeof lng !== "number") {
      el.innerHTML = `
        <div class="empty-state" style="padding:2rem 1rem;">
          <p style="margin:0;font-weight:600;color:var(--brand-navy);">No GPS coordinates attached</p>
          <p class="text-sm text-muted" style="margin:0.35rem 0 0;">Citizen submitted this complaint using manual street/area address: ${global.CivicAuth.escapeHtml(address)}</p>
        </div>
      `;
      return;
    }

    if (!isLeafletReady()) {
      renderOfflineFallback(el, lat, lng, title);
      return;
    }

    const map = global.L.map(containerId, { maxZoom: 19 }).setView([lat, lng], 18);
    attachLayerBar(map, el, "hybrid");

    global.L.marker([lat, lng])
      .addTo(map)
      .bindPopup(
        `<strong>${global.CivicAuth.escapeHtml(title)}</strong><br>${global.CivicAuth.escapeHtml(address)}`
      )
      .openPopup();
  }

  function getStatusMarkerColor(status) {
    switch (status) {
      case "Pending":
        return "#d97706";
      case "Assigned":
        return "#4f46e5";
      case "In Progress":
        return "#0284c7";
      case "Resolved":
        return "#16a34a";
      default:
        return "#175491";
    }
  }

  function createMultiComplaintMap(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return null;

    if (!isLeafletReady()) {
      renderOfflineFallback(el, DEFAULT_CENTER[0], DEFAULT_CENTER[1], "Karnataka Complaints Map");
      return {
        updateMarkers() {},
        invalidateSize() {},
      };
    }

    const map = global.L.map(containerId, { maxZoom: 19 }).setView(DEFAULT_CENTER, 8);
    attachLayerBar(map, el, "hybrid");

    const layerGroup = global.L.layerGroup().addTo(map);

    return {
      invalidateSize() {
        setTimeout(() => map.invalidateSize(), 120);
      },
      updateMarkers(complaints, onOpenComplaint) {
        layerGroup.clearLayers();
        const coords = [];

        complaints.forEach((cmp) => {
          if (typeof cmp.latitude !== "number" || typeof cmp.longitude !== "number") {
            return;
          }
          coords.push([cmp.latitude, cmp.longitude]);

          const marker = global.L.circleMarker([cmp.latitude, cmp.longitude], {
            radius: 10,
            fillColor: getStatusMarkerColor(cmp.status),
            color: "#ffffff",
            weight: 2.5,
            opacity: 1,
            fillOpacity: 0.92,
          });

          const popupEl = document.createElement("div");
          popupEl.style.minWidth = "220px";
          const locLine = cmp.gram_panchayat
            ? `${cmp.gram_panchayat} (${cmp.village || ""})`
            : cmp.address;
          popupEl.innerHTML = `
            <div style="font-size:0.76rem;font-weight:700;color:#175491;">${global.CivicAuth.escapeHtml(cmp.reference_id)} • ${global.CivicAuth.escapeHtml(cmp.status)}</div>
            <div style="font-weight:700;margin:0.2rem 0;color:#0d253f;">${global.CivicAuth.escapeHtml(cmp.title)}</div>
            <div style="font-size:0.8rem;color:#4a596a;margin-bottom:0.45rem;">${global.CivicAuth.escapeHtml(cmp.category)} — ${global.CivicAuth.escapeHtml(locLine)}</div>
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" data-open-id="${global.CivicAuth.escapeHtml(cmp.id)}">Inspect &amp; Manage</button>
              <a href="${buildStreetViewUrl(cmp.latitude, cmp.longitude)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Street View</a>
            </div>
          `;

          popupEl.querySelector("button").addEventListener("click", () => {
            if (onOpenComplaint) onOpenComplaint(cmp.id);
          });

          marker.bindPopup(popupEl);
          marker.addTo(layerGroup);
        });

        if (coords.length > 0) {
          map.fitBounds(coords, { padding: [35, 35], maxZoom: 17 });
        } else {
          map.setView(DEFAULT_CENTER, 8);
        }
      },
    };
  }

  global.CivicMap = {
    createPickerMap,
    renderSingleComplaintMap,
    createMultiComplaintMap,
    buildStreetViewUrl,
    buildSatelliteMapsUrl,
  };
})(window);
