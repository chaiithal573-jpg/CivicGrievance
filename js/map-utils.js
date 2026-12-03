/**
 * Leaflet + OpenStreetMap Helpers centered on Shivamogga, Karnataka, India.
 * Provides interactive pin picker, single-issue read-only map, and multi-marker authority map.
 */
(function (global) {
  "use strict";

  const DEFAULT_CENTER = [13.9299, 75.5681]; // Shivamogga

  function isLeafletReady() {
    return typeof global.L !== "undefined";
  }

  function renderOfflineFallback(containerEl, lat, lng, label) {
    const hasCoords = typeof lat === "number" && typeof lng === "number";
    const coordsText = hasCoords
      ? `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      : "No GPS coordinates attached";
    const osmLink = hasCoords
      ? `<a href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">View on OpenStreetMap</a>`
      : "";

    containerEl.innerHTML = `
      <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1.25rem;text-align:center;color:var(--text-secondary);background:#f1f5f9;">
        <strong>Map Preview (${global.CivicAuth.escapeHtml(label || "Location")})</strong>
        <p style="margin:0.4rem 0 0.75rem;font-size:0.86rem;">${global.CivicAuth.escapeHtml(coordsText)}</p>
        ${osmLink}
      </div>
    `;
  }

  function createPickerMap(containerId, initialLat, initialLng, onSelectCoords) {
    const el = document.getElementById(containerId);
    if (!el) return null;

    if (!isLeafletReady()) {
      renderOfflineFallback(el, initialLat, initialLng, "Shivamogga Interactive Map");
      return {
        setCoordinates(lat, lng) {
          renderOfflineFallback(el, lat, lng, "Selected Coordinates");
        },
      };
    }

    const startLat = typeof initialLat === "number" ? initialLat : DEFAULT_CENTER[0];
    const startLng = typeof initialLng === "number" ? initialLng : DEFAULT_CENTER[1];

    const map = global.L.map(containerId).setView([startLat, startLng], 14);
    global.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    let marker = null;
    if (typeof initialLat === "number" && typeof initialLng === "number") {
      marker = global.L.marker([initialLat, initialLng], { draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        if (onSelectCoords) onSelectCoords(pos.lat, pos.lng);
      });
    }

    function placeMarker(lat, lng, pan = true) {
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
        map.setView([lat, lng], 16);
      }
    }

    map.on("click", (e) => {
      placeMarker(e.latlng.lat, e.latlng.lng, false);
      if (onSelectCoords) onSelectCoords(e.latlng.lat, e.latlng.lng);
    });

    return {
      map,
      setCoordinates(lat, lng) {
        placeMarker(lat, lng, true);
      },
      clearMarker() {
        if (marker) {
          map.removeLayer(marker);
          marker = null;
        }
        map.setView(DEFAULT_CENTER, 13);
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

    const map = global.L.map(containerId).setView([lat, lng], 16);
    global.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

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
      renderOfflineFallback(el, DEFAULT_CENTER[0], DEFAULT_CENTER[1], "Shivamogga Complaints Map");
      return {
        updateMarkers() {},
        invalidateSize() {},
      };
    }

    const map = global.L.map(containerId).setView(DEFAULT_CENTER, 13);
    global.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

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
          popupEl.style.minWidth = "210px";
          popupEl.innerHTML = `
            <div style="font-size:0.76rem;font-weight:700;color:#175491;">${global.CivicAuth.escapeHtml(cmp.reference_id)} • ${global.CivicAuth.escapeHtml(cmp.status)}</div>
            <div style="font-weight:700;margin:0.2rem 0;color:#0d253f;">${global.CivicAuth.escapeHtml(cmp.title)}</div>
            <div style="font-size:0.8rem;color:#4a596a;margin-bottom:0.45rem;">${global.CivicAuth.escapeHtml(cmp.category)} — ${global.CivicAuth.escapeHtml(cmp.address)}</div>
            <button type="button" class="btn btn-primary btn-sm" data-open-id="${global.CivicAuth.escapeHtml(cmp.id)}">Inspect &amp; Manage</button>
          `;

          popupEl.querySelector("button").addEventListener("click", () => {
            if (onOpenComplaint) onOpenComplaint(cmp.id);
          });

          marker.bindPopup(popupEl);
          marker.addTo(layerGroup);
        });

        if (coords.length > 0) {
          map.fitBounds(coords, { padding: [35, 35], maxZoom: 15 });
        } else {
          map.setView(DEFAULT_CENTER, 13);
        }
      },
    };
  }

  global.CivicMap = {
    createPickerMap,
    renderSingleComplaintMap,
    createMultiComplaintMap,
  };
})(window);
