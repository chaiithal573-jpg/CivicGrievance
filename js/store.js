/**
 * CivicStore — API Client connected to Flask + SQLite backend.
 * Uses same-origin session cookies for authentication and role enforcement.
 */
(function (global) {
  "use strict";

  const CATEGORIES = [
    "Road/Pothole",
    "Streetlight",
    "Drainage/Sewage",
    "Garbage/Waste",
    "Water Supply/Leakage",
    "Other Civic Issue",
  ];

  const STATUSES = ["Pending", "Assigned", "In Progress", "Resolved"];

  const LOCAL_OFFICES = [
    "Shivamogga City Corp — Gopalagowda Extension",
    "Shivamogga City Corp — Vinoba Nagar",
    "Shivamogga City Corp — Vidyanagar",
    "Shivamogga City Corp — Durgigudi",
    "Shivamogga City Corp — Gandhi Bazaar",
    "Shivamogga City Corp — Sagar Road",
    "Other / General Shivamogga Zone",
  ];

  const MUNICIPAL_TEAMS = [
    "Roads & Civil Maintenance Squad A",
    "Electrical & Streetlight Unit",
    "UGD & Drainage Response Team",
    "Solid Waste Management Crew",
    "Water Supply & Pipeline Engineers",
    "Ward Engineering Inspector",
  ];

  const SHIVAMOGGA_CENTER = { lat: 13.9299, lng: 75.5681 };

  // On deployed hosts (e.g. Vercel) or Flask on :5000, use same-origin relative URLs.
  // When opened on a local static server (e.g. Live Server :5500) or file://, point to Flask on :5000.
  const host = global.location.hostname || "";
  const isLocalHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
  const API_BASE =
    global.location.protocol === "file:"
      ? "http://127.0.0.1:5000"
      : isLocalHost && global.location.port && global.location.port !== "5000"
      ? "http://" + (host === "[::1]" ? "127.0.0.1" : host) + ":5000"
      : "";

  function resolveAssetUrl(path) {
    if (!path) return "";
    if (/^https?:\/\//i.test(path)) return path;
    return API_BASE + path;
  }

  async function apiRequest(url, options = {}) {
    const fetchOpts = Object.assign({ credentials: "include" }, options);
    const isFormData =
      typeof FormData !== "undefined" && fetchOpts.body instanceof FormData;

    if (!isFormData && fetchOpts.body && typeof fetchOpts.body !== "string") {
      fetchOpts.headers = Object.assign(
        { "Content-Type": "application/json" },
        fetchOpts.headers || {}
      );
      fetchOpts.body = JSON.stringify(fetchOpts.body);
    }

    try {
      const response = await fetch(API_BASE + url, fetchOpts);
      const contentType = response.headers.get("content-type") || "";
      const isJson = contentType.includes("application/json");
      const data = isJson ? await response.json().catch(() => ({})) : {};

      if (!response.ok) {
        let errorMsg = data.error || `Request failed (${response.status}).`;
        if (response.status === 404 && !isJson) {
          errorMsg =
            "API endpoint not found (404). Make sure Flask is running on http://127.0.0.1:5000 (run: python app.py).";
        }
        return {
          ok: false,
          status: response.status,
          error: errorMsg,
        };
      }
      return Object.assign({ ok: true, status: response.status }, data);
    } catch (_err) {
      return {
        ok: false,
        status: 0,
        error:
          "Unable to reach the Flask backend at " +
          (API_BASE || global.location.origin) +
          ". Run 'python app.py' in c:\\publicGrivience.",
      };
    }
  }

  async function fetchCurrentUser() {
    const res = await apiRequest("/api/auth/me", { method: "GET" });
    return res.ok ? res.user : null;
  }

  async function registerCitizen(payload) {
    return apiRequest("/api/auth/register", {
      method: "POST",
      body: payload,
    });
  }

  async function authenticate(identifier, password, expectedRole) {
    return apiRequest("/api/auth/login", {
      method: "POST",
      body: { identifier, password, expected_role: expectedRole },
    });
  }

  async function logout() {
    return apiRequest("/api/auth/logout", { method: "POST" });
  }

  async function getComplaints() {
    const res = await apiRequest("/api/complaints", { method: "GET" });
    return res.ok ? res.complaints || [] : [];
  }

  async function getComplaintById(idOrRef) {
    const res = await apiRequest(
      "/api/complaints/" + encodeURIComponent(idOrRef),
      { method: "GET" }
    );
    return res.ok ? res.complaint : null;
  }

  async function createComplaint(payload) {
    const formData = new FormData();
    formData.append("category", payload.category);
    formData.append("local_office", payload.local_office || payload.gram_panchayat || LOCAL_OFFICES[0]);
    formData.append("district", payload.district || "");
    formData.append("taluk", payload.taluk || "");
    formData.append("village", payload.village || "");
    formData.append("gram_panchayat", payload.gram_panchayat || "");
    formData.append("title", payload.title);
    formData.append("description", payload.description);
    formData.append("address", payload.address);

    if (typeof payload.latitude === "number" && typeof payload.longitude === "number") {
      formData.append("latitude", String(payload.latitude));
      formData.append("longitude", String(payload.longitude));
    }
    if (payload.photoFile) {
      formData.append("photo", payload.photoFile);
    }

    return apiRequest("/api/complaints", {
      method: "POST",
      body: formData,
    });
  }

  async function assignAndUpdateComplaint(complaintId, changes) {
    return apiRequest("/api/complaints/" + encodeURIComponent(complaintId), {
      method: "PATCH",
      body: {
        assigned_worker: (changes.assignedWorker || "").trim(),
        gram_panchayat:
          changes.gramPanchayat !== undefined
            ? String(changes.gramPanchayat).trim()
            : undefined,
        new_status: changes.newStatus,
        note: (changes.note || "").trim(),
      },
    });
  }

  async function getDistricts() {
    const res = await apiRequest("/api/villages/districts", { method: "GET" });
    return res.ok ? res.districts || [] : [];
  }

  async function searchVillages(query, district = "") {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (district) params.set("district", district);
    params.set("limit", "15");
    const res = await apiRequest("/api/villages/search?" + params.toString(), {
      method: "GET",
    });
    return res.ok ? res.villages || [] : [];
  }

  async function getNearestVillage(lat, lng) {
    const params = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
    });
    const res = await apiRequest("/api/villages/nearest?" + params.toString(), {
      method: "GET",
    });
    return res.ok ? res.village : null;
  }

  async function getNotifications() {
    const res = await apiRequest("/api/notifications", { method: "GET" });
    return res.ok ? res.notifications || [] : [];
  }

  async function markNotificationRead(notifId) {
    return apiRequest(
      "/api/notifications/" + encodeURIComponent(notifId) + "/read",
      { method: "POST" }
    );
  }

  async function markAllNotificationsRead() {
    return apiRequest("/api/notifications/read-all", { method: "POST" });
  }

  global.CivicStore = {
    CATEGORIES,
    STATUSES,
    LOCAL_OFFICES,
    MUNICIPAL_TEAMS,
    SHIVAMOGGA_CENTER,
    fetchCurrentUser,
    registerCitizen,
    authenticate,
    logout,
    getComplaints,
    getComplaintById,
    createComplaint,
    assignAndUpdateComplaint,
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    getDistricts,
    searchVillages,
    getNearestVillage,
    resolveAssetUrl,
  };
})(window);
