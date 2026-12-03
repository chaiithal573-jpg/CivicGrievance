/**
 * Main Application Controller for CivicPulse Shivamogga
 * Connects all HTML views to the Flask + SQLite backend via CivicStore.
 */
(function (global) {
  "use strict";

  const Store = global.CivicStore;
  const Auth = global.CivicAuth;
  const MapUtils = global.CivicMap;

  function setFieldError(inputId, errId, message) {
    const input = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (input) {
      input.classList.toggle("is-invalid", Boolean(message));
    }
    if (err) {
      err.textContent = message || "";
      err.classList.toggle("visible", Boolean(message));
    }
  }

  function showInlineAlert(containerId, message, type = "danger") {
    const host = document.getElementById(containerId);
    if (!host) return;
    if (!message) {
      host.innerHTML = "";
      return;
    }
    host.innerHTML = `<div class="alert alert-${type}" role="alert">${Auth.escapeHtml(message)}</div>`;
  }

  function wirePasswordToggles() {
    document.querySelectorAll("[data-toggle-pw]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-pw");
        const input = document.getElementById(targetId);
        if (!input) return;
        const isPw = input.type === "password";
        input.type = isPw ? "text" : "password";
        btn.textContent = isPw ? "Hide" : "Show";
      });
    });
  }

  function renderTimeline(listEl, updates) {
    if (!listEl) return;
    if (!updates || updates.length === 0) {
      listEl.innerHTML = '<li class="text-muted text-sm">No update history recorded yet.</li>';
      return;
    }

    listEl.innerHTML = updates
      .slice()
      .reverse()
      .map((u) => {
        const badgeCls = Auth.statusClass(u.new_status);
        const transition = u.old_status
          ? `${Auth.escapeHtml(u.old_status)} &rarr; <strong>${Auth.escapeHtml(u.new_status)}</strong>`
          : `<strong>${Auth.escapeHtml(u.new_status)}</strong>`;
        return `
          <li class="timeline-item">
            <div class="timeline-meta">
              <span>${Auth.escapeHtml(Auth.formatDateTime(u.created_at))}</span> &bull;
              <span>${Auth.escapeHtml(u.updated_by)}</span>
            </div>
            <div>
              <span class="status-badge ${badgeCls}">${Auth.escapeHtml(u.new_status)}</span>
              <span class="text-sm text-muted" style="margin-left:0.4rem;">${transition}</span>
            </div>
            <p class="timeline-note">${Auth.escapeHtml(u.note)}</p>
          </li>
        `;
      })
      .join("");
  }

  /* ========================================================================
     1. Landing / Role Selection Page
     ======================================================================== */
  async function initLanding() {
    const user = await Auth.fetchSession();
    Auth.renderHeader("home", user);
    Auth.renderFooter();

    const notice = Auth.getQueryParam("notice");
    if (notice === "logged_out") {
      showInlineAlert("landingNoticeHost", "You have signed out cleanly.", "info");
    }

    const banner = document.getElementById("activeSessionBanner");
    if (user && banner) {
      const dashHref =
        user.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html";
      banner.classList.remove("hidden");
      banner.innerHTML = `
        <div class="alert alert-success" style="justify-content:space-between;align-items:center;flex-wrap:wrap;">
          <span>Signed in as <strong>${Auth.escapeHtml(user.full_name)}</strong> (${Auth.escapeHtml(user.role)}).</span>
          <a href="${dashHref}" class="btn btn-primary btn-sm">Go to Dashboard &rarr;</a>
        </div>
      `;
    }
  }

  /* ========================================================================
     2. Citizen Registration Page
     ======================================================================== */
  async function initCitizenRegister() {
    const existing = await Auth.fetchSession();
    if (existing) {
      global.location.replace(
        existing.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html"
      );
      return;
    }

    Auth.renderHeader("citizen-register", null);
    Auth.renderFooter();
    wirePasswordToggles();

    const form = document.getElementById("citizenRegisterForm");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showInlineAlert("registerAlert", "");

      const fullName = document.getElementById("regFullName").value.trim();
      const phone = document.getElementById("regPhone").value.trim();
      const email = document.getElementById("regEmail").value.trim();
      const street = document.getElementById("regStreet").value.trim();
      const city = document.getElementById("regCity").value.trim();
      const pin = document.getElementById("regPin").value.trim();
      const pw = document.getElementById("regPassword").value;
      const confirmPw = document.getElementById("regConfirmPassword").value;

      let valid = true;

      if (fullName.length < 3) {
        setFieldError("regFullName", "errRegFullName", "Enter your full name (at least 3 characters).");
        valid = false;
      } else {
        setFieldError("regFullName", "errRegFullName", "");
      }

      if (!/^[6-9]\d{9}$/.test(phone)) {
        setFieldError("regPhone", "errRegPhone", "Enter a valid 10-digit Indian mobile number.");
        valid = false;
      } else {
        setFieldError("regPhone", "errRegPhone", "");
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setFieldError("regEmail", "errRegEmail", "Enter a valid email address.");
        valid = false;
      } else {
        setFieldError("regEmail", "errRegEmail", "");
      }

      if (street.length < 5) {
        setFieldError("regStreet", "errRegStreet", "Enter your street, cross, or area address.");
        valid = false;
      } else {
        setFieldError("regStreet", "errRegStreet", "");
      }

      if (city.length < 2) {
        setFieldError("regCity", "errRegCity", "Enter your city or town.");
        valid = false;
      } else {
        setFieldError("regCity", "errRegCity", "");
      }

      if (!/^\d{6}$/.test(pin)) {
        setFieldError("regPin", "errRegPin", "Enter a valid 6-digit PIN code.");
        valid = false;
      } else {
        setFieldError("regPin", "errRegPin", "");
      }

      if (pw.length < 6) {
        setFieldError("regPassword", "errRegPassword", "Password must be at least 6 characters.");
        valid = false;
      } else {
        setFieldError("regPassword", "errRegPassword", "");
      }

      if (confirmPw !== pw || !confirmPw) {
        setFieldError("regConfirmPassword", "errRegConfirmPassword", "Passwords do not match.");
        valid = false;
      } else {
        setFieldError("regConfirmPassword", "errRegConfirmPassword", "");
      }

      if (!valid) {
        showInlineAlert("registerAlert", "Please fix the highlighted fields before continuing.");
        return;
      }

      const btn = document.getElementById("registerSubmitBtn");
      btn.disabled = true;
      btn.textContent = "Creating Account...";

      const res = await Store.registerCitizen({
        full_name: fullName,
        phone,
        email,
        street_address: street,
        city,
        pin_code: pin,
        password: pw,
      });

      if (!res.ok) {
        btn.disabled = false;
        btn.textContent = "Create Citizen Account";
        showInlineAlert("registerAlert", res.error);
        return;
      }

      Auth.showToast("Citizen account created! Redirecting to login...", "success");
      setTimeout(() => {
        global.location.href =
          "citizen-login.html?registered=1&email=" + encodeURIComponent(email);
      }, 650);
    });
  }

  /* ========================================================================
     3. Citizen Login Page
     ======================================================================== */
  async function initCitizenLogin() {
    const existing = await Auth.fetchSession();
    if (existing) {
      global.location.replace(
        existing.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html"
      );
      return;
    }

    Auth.renderHeader("citizen-login", null);
    Auth.renderFooter();
    wirePasswordToggles();

    const notice = Auth.getQueryParam("notice");
    const registered = Auth.getQueryParam("registered");
    const prefillEmail = Auth.getQueryParam("email");

    if (registered === "1") {
      showInlineAlert(
        "citizenLoginAlert",
        "Registration successful! Sign in with your registered email/phone and password.",
        "success"
      );
      if (prefillEmail) {
        document.getElementById("citLoginId").value = prefillEmail;
      }
    } else if (notice === "auth_required") {
      showInlineAlert("citizenLoginAlert", "Please sign in as a citizen to continue.", "info");
    } else if (notice === "role_restricted") {
      showInlineAlert(
        "citizenLoginAlert",
        "That page is restricted to a different role.",
        "warning"
      );
    }

    const demoBtn = document.getElementById("fillDemoCitizenBtn");
    if (demoBtn) {
      demoBtn.addEventListener("click", () => {
        document.getElementById("citLoginId").value = "ananya.rao@example.com";
        document.getElementById("citLoginPw").value = "Citizen@123";
        setFieldError("citLoginId", "errCitLoginId", "");
        setFieldError("citLoginPw", "errCitLoginPw", "");
      });
    }

    const form = document.getElementById("citizenLoginForm");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showInlineAlert("citizenLoginAlert", "");

      const identifier = document.getElementById("citLoginId").value.trim();
      const pw = document.getElementById("citLoginPw").value;

      let valid = true;
      if (!identifier) {
        setFieldError("citLoginId", "errCitLoginId", "Enter your email address or phone number.");
        valid = false;
      } else {
        setFieldError("citLoginId", "errCitLoginId", "");
      }

      if (!pw) {
        setFieldError("citLoginPw", "errCitLoginPw", "Enter your password.");
        valid = false;
      } else {
        setFieldError("citLoginPw", "errCitLoginPw", "");
      }

      if (!valid) return;

      const btn = document.getElementById("citLoginBtn");
      btn.disabled = true;
      btn.textContent = "Signing In...";

      const res = await Store.authenticate(identifier, pw, "citizen");
      if (!res.ok) {
        btn.disabled = false;
        btn.textContent = "Sign In to Citizen Dashboard";
        showInlineAlert("citizenLoginAlert", res.error);
        return;
      }

      Auth.showToast("Welcome back, " + res.user.full_name + "!", "success");
      global.location.href = "citizen-dashboard.html";
    });
  }

  /* ========================================================================
     4. Authority Login Page
     ======================================================================== */
  async function initAuthorityLogin() {
    const existing = await Auth.fetchSession();
    if (existing) {
      global.location.replace(
        existing.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html"
      );
      return;
    }

    Auth.renderHeader("authority-login", null);
    Auth.renderFooter();
    wirePasswordToggles();

    const notice = Auth.getQueryParam("notice");
    if (notice === "auth_required") {
      showInlineAlert(
        "authorityLoginAlert",
        "Authorised municipal staff login is required to view the Authority Console.",
        "info"
      );
    }

    const demoBtn = document.getElementById("fillDemoAuthorityBtn");
    if (demoBtn) {
      demoBtn.addEventListener("click", () => {
        document.getElementById("authLoginId").value = "officer@shivamogga.civic";
        document.getElementById("authLoginPw").value = "Authority@123";
        setFieldError("authLoginId", "errAuthLoginId", "");
        setFieldError("authLoginPw", "errAuthLoginPw", "");
      });
    }

    const form = document.getElementById("authorityLoginForm");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showInlineAlert("authorityLoginAlert", "");

      const identifier = document.getElementById("authLoginId").value.trim();
      const pw = document.getElementById("authLoginPw").value;

      let valid = true;
      if (!identifier) {
        setFieldError("authLoginId", "errAuthLoginId", "Enter your official email or phone.");
        valid = false;
      } else {
        setFieldError("authLoginId", "errAuthLoginId", "");
      }

      if (!pw) {
        setFieldError("authLoginPw", "errAuthLoginPw", "Enter your password.");
        valid = false;
      } else {
        setFieldError("authLoginPw", "errAuthLoginPw", "");
      }

      if (!valid) return;

      const btn = document.getElementById("authLoginBtn");
      btn.disabled = true;
      btn.textContent = "Signing In...";

      const res = await Store.authenticate(identifier, pw, "authority");
      if (!res.ok) {
        btn.disabled = false;
        btn.textContent = "Sign In to Authority Dashboard";
        showInlineAlert("authorityLoginAlert", res.error);
        return;
      }

      Auth.showToast("Signed in to Authority Console.", "success");
      global.location.href = "authority-dashboard.html";
    });
  }

  /* ========================================================================
     5. Citizen Dashboard Page
     ======================================================================== */
  async function initCitizenDashboard() {
    const user = await Auth.requireRole("citizen");
    if (!user) return;

    Auth.renderHeader("citizen-dashboard", user);
    Auth.renderFooter();

    if (Auth.getQueryParam("notice") === "role_restricted") {
      showInlineAlert(
        "citizenDashAlert",
        "Authority pages are restricted to municipal staff. You can manage your own complaints below.",
        "warning"
      );
    }

    document.getElementById("citizenWelcomeHeading").textContent =
      "Welcome, " + user.full_name;
    document.getElementById("citizenAddressSubtitle").textContent =
      `${user.street_address}, ${user.city} - ${user.pin_code}`;

    const catSelect = document.getElementById("citCategoryFilter");
    Store.CATEGORIES.forEach((cat) => {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = cat;
      catSelect.appendChild(opt);
    });

    const [allMyComplaints, initialNotifs] = await Promise.all([
      Store.getComplaints(),
      Store.getNotifications(),
    ]);

    document.getElementById("citStatTotal").textContent = allMyComplaints.length;
    document.getElementById("citStatPending").textContent = allMyComplaints.filter(
      (c) => c.status === "Pending"
    ).length;
    document.getElementById("citStatAssigned").textContent = allMyComplaints.filter(
      (c) => c.status === "Assigned"
    ).length;
    document.getElementById("citStatProgress").textContent = allMyComplaints.filter(
      (c) => c.status === "In Progress"
    ).length;
    document.getElementById("citStatResolved").textContent = allMyComplaints.filter(
      (c) => c.status === "Resolved"
    ).length;

    const searchInput = document.getElementById("citSearchInput");
    const statusFilter = document.getElementById("citStatusFilter");
    const resetBtn = document.getElementById("citResetFiltersBtn");

    function renderComplaintsTable() {
      const q = searchInput.value.trim().toLowerCase();
      const st = statusFilter.value;
      const cat = catSelect.value;

      const filtered = allMyComplaints.filter((c) => {
        if (st && c.status !== st) return false;
        if (cat && c.category !== cat) return false;
        if (
          q &&
          !c.reference_id.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !c.address.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });

      document.getElementById("citCountCaption").textContent =
        filtered.length + (filtered.length === 1 ? " record" : " records");

      const host = document.getElementById("citComplaintsContainer");
      if (filtered.length === 0) {
        host.innerHTML = `
          <div class="empty-state">
            <h3>${allMyComplaints.length === 0 ? "No complaints submitted yet" : "No matching complaints found"}</h3>
            <p>${
              allMyComplaints.length === 0
                ? "Report a pothole, streetlight outage, drainage, garbage, or water issue in your locality."
                : "Try clearing your search or status filter."
            }</p>
            ${
              allMyComplaints.length === 0
                ? '<a href="submit-complaint.html" class="btn btn-primary">Submit Your First Complaint</a>'
                : ""
            }
          </div>
        `;
        return;
      }

      const rows = filtered
        .map((c) => {
          const workerText = c.assigned_worker
            ? Auth.escapeHtml(c.assigned_worker)
            : '<span class="text-muted">Not assigned yet</span>';
          return `
            <tr>
              <td>
                <a href="complaint-detail.html?id=${encodeURIComponent(c.id)}" class="ref-code">${Auth.escapeHtml(c.reference_id)}</a>
              </td>
              <td>
                <div class="fw-600">${Auth.escapeHtml(c.title)}</div>
                <div class="text-sm text-muted">${Auth.escapeHtml(c.address)}</div>
                ${c.gram_panchayat || c.village ? `<div class="text-sm" style="color:var(--brand-teal);font-weight:600;">${Auth.escapeHtml(c.gram_panchayat || c.village)}${c.district ? " (" + Auth.escapeHtml(c.district) + ")" : ""}</div>` : ""}
              </td>
              <td><span class="category-chip">${Auth.escapeHtml(c.category)}</span></td>
              <td><span class="status-badge ${Auth.statusClass(c.status)}">${Auth.escapeHtml(c.status)}</span></td>
              <td class="text-sm">${workerText}</td>
              <td class="text-sm text-muted">
                <div>Sub: ${Auth.escapeHtml(Auth.formatDateTime(c.created_at))}</div>
                <div>Upd: ${Auth.escapeHtml(Auth.formatDateTime(c.updated_at))}</div>
              </td>
              <td>
                <a href="complaint-detail.html?id=${encodeURIComponent(c.id)}" class="btn btn-secondary btn-sm">Track</a>
              </td>
            </tr>
          `;
        })
        .join("");

      host.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Ref ID</th>
                <th>Issue &amp; Location</th>
                <th>Category</th>
                <th>Status</th>
                <th>Assigned Worker</th>
                <th>Dates</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }

    function renderNotifications(notifs) {
      const unreadCount = notifs.filter((n) => !n.read).length;
      const badge = document.getElementById("unreadBadge");
      if (unreadCount > 0) {
        badge.textContent = unreadCount + " new";
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }

      const listEl = document.getElementById("citNotificationsList");
      if (notifs.length === 0) {
        listEl.innerHTML =
          '<div class="text-sm text-muted">No status updates yet. You will see updates here when municipal staff review your complaints.</div>';
        return;
      }

      listEl.innerHTML = notifs
        .slice(0, 8)
        .map(
          (n) => `
          <div class="notif-item ${n.read ? "" : "unread"}">
            <div>
              <p>${Auth.escapeHtml(n.message)}</p>
              <span class="notif-time">${Auth.escapeHtml(Auth.formatDateTime(n.created_at))}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:0.35rem;align-items:flex-end;">
              <a href="complaint-detail.html?id=${encodeURIComponent(n.complaint_id)}" class="btn btn-secondary btn-sm" data-read-notif="${Auth.escapeHtml(n.id)}">Open</a>
            </div>
          </div>
        `
        )
        .join("");

      listEl.querySelectorAll("[data-read-notif]").forEach((link) => {
        link.addEventListener("click", async () => {
          await Store.markNotificationRead(link.getAttribute("data-read-notif"));
        });
      });
    }

    searchInput.addEventListener("input", renderComplaintsTable);
    statusFilter.addEventListener("change", renderComplaintsTable);
    catSelect.addEventListener("change", renderComplaintsTable);
    resetBtn.addEventListener("click", () => {
      searchInput.value = "";
      statusFilter.value = "";
      catSelect.value = "";
      renderComplaintsTable();
    });

    document.getElementById("markAllReadBtn").addEventListener("click", async () => {
      await Store.markAllNotificationsRead();
      const updated = await Store.getNotifications();
      renderNotifications(updated);
      Auth.showToast("All notifications marked as read.", "info");
    });

    renderComplaintsTable();
    renderNotifications(initialNotifs);
  }

  /* ========================================================================
     6. Submit Complaint Page
     ======================================================================== */
  async function initSubmitComplaint() {
    const user = await Auth.requireRole("citizen");
    if (!user) return;

    Auth.renderHeader("submit-complaint", user);
    Auth.renderFooter();

    const catSelect = document.getElementById("cmpCategory");
    Store.CATEGORIES.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = c;
      catSelect.appendChild(opt);
    });

    const districtSelect = document.getElementById("cmpDistrictFilter");
    const villageInput = document.getElementById("cmpVillageSearch");
    const autocompleteList = document.getElementById("villageAutocompleteList");
    const villageMeta = document.getElementById("selectedVillageMeta");
    const gpInput = document.getElementById("cmpGramPanchayat");
    const gpDatalist = document.getElementById("gpSuggestionsList");
    const addressInput = document.getElementById("cmpAddress");

    function populateGpSuggestions(villageName, talukName) {
      const suggestions = [];
      if (villageName) {
        suggestions.push(`${villageName} Gram Panchayat`);
      }
      if (talukName) {
        suggestions.push(`${talukName} Gram Panchayat`);
        suggestions.push(`${talukName} Town Panchayat / Municipality`);
      }
      Store.LOCAL_OFFICES.forEach((o) => {
        if (!suggestions.includes(o)) suggestions.push(o);
      });
      gpDatalist.innerHTML = suggestions
        .map((s) => `<option value="${Auth.escapeHtml(s)}"></option>`)
        .join("");
    }

    populateGpSuggestions("", "");

    Store.getDistricts().then((districts) => {
      districts.forEach((d) => {
        const opt = document.createElement("option");
        opt.value = d;
        opt.textContent = d;
        districtSelect.appendChild(opt);
      });
    });

    let selectedLat = null;
    let selectedLng = null;
    let selectedPhotoFile = null;
    let selectedVillage = { name: "", taluk: "", district: "" };
    let searchTimer = null;

    const coordsDisplay = document.getElementById("coordsDisplay");
    const gpsStatusMsg = document.getElementById("gpsStatusMsg");
    const streetViewHost = document.getElementById("submitStreetViewHost");
    const streetViewLink = document.getElementById("submitStreetViewLink");
    const satExternalLink = document.getElementById("submitSatExternalLink");

    function updateCoordsUi(lat, lng) {
      if (typeof lat === "number" && typeof lng === "number") {
        selectedLat = Number(lat.toFixed(6));
        selectedLng = Number(lng.toFixed(6));
        coordsDisplay.textContent = `${selectedLat}, ${selectedLng}`;
        streetViewLink.href = MapUtils.buildStreetViewUrl(selectedLat, selectedLng);
        satExternalLink.href = MapUtils.buildSatelliteMapsUrl(selectedLat, selectedLng);
        streetViewHost.classList.remove("hidden");
      } else {
        selectedLat = null;
        selectedLng = null;
        coordsDisplay.textContent = "None (Manual address only)";
        streetViewHost.classList.add("hidden");
      }
    }

    function applySelectedVillage(v, { panMap = true, overwriteGp = true } = {}) {
      if (!v) return;
      selectedVillage = {
        name: v.name || "",
        taluk: v.taluk || "",
        district: v.district || "",
      };
      villageInput.value = v.name;
      setFieldError("cmpVillageSearch", "errCmpVillage", "");

      const distLabel = v.distance_km !== undefined ? ` (~${v.distance_km} km from pin)` : "";
      villageMeta.textContent = `Selected: ${v.name}, ${v.taluk} Taluk, ${v.district} District, Karnataka${distLabel}`;
      populateGpSuggestions(v.name, v.taluk);

      if (overwriteGp || !gpInput.value.trim()) {
        gpInput.value = v.suggested_gp || `${v.name} Gram Panchayat`;
        setFieldError("cmpGramPanchayat", "errCmpOffice", "");
      }

      if (!addressInput.value.trim()) {
        addressInput.value = `${v.name}, ${v.taluk} Taluk, ${v.district} District, Karnataka`;
      }

      if (panMap && typeof v.latitude === "number" && typeof v.longitude === "number") {
        updateCoordsUi(v.latitude, v.longitude);
        if (pickerMap) pickerMap.setCoordinates(v.latitude, v.longitude, 17);
        gpsStatusMsg.textContent =
          "Map zoomed to " + v.name + ". Switch to Satellite (Houses) above to see houses and drag/click the pin onto the exact spot.";
      }
    }

    async function runVillageSearch() {
      const q = villageInput.value.trim();
      const dist = districtSelect.value;
      if (q.length < 2 && !dist) {
        autocompleteList.classList.remove("open");
        autocompleteList.innerHTML = "";
        return;
      }

      const matches = await Store.searchVillages(q, dist);
      if (matches.length === 0) {
        autocompleteList.innerHTML =
          '<div class="autocomplete-item"><span class="autocomplete-item-title">No matching Karnataka village found</span><span class="autocomplete-item-sub">Check spelling, clear District filter, or keep typing your locality manually.</span></div>';
        autocompleteList.classList.add("open");
        return;
      }

      autocompleteList.innerHTML = matches
        .map(
          (v, idx) => `
          <button type="button" class="autocomplete-item" role="option" data-v-idx="${idx}">
            <span class="autocomplete-item-title">${Auth.escapeHtml(v.name)}</span>
            <span class="autocomplete-item-sub">${Auth.escapeHtml(v.taluk)} Taluk, ${Auth.escapeHtml(v.district)} District • Suggested: ${Auth.escapeHtml(v.suggested_gp)}</span>
          </button>
        `
        )
        .join("");
      autocompleteList.classList.add("open");

      autocompleteList.querySelectorAll("[data-v-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = matches[Number(btn.getAttribute("data-v-idx"))];
          autocompleteList.classList.remove("open");
          applySelectedVillage(picked, { panMap: true, overwriteGp: true });
        });
      });
    }

    villageInput.addEventListener("input", () => {
      selectedVillage = {
        name: villageInput.value.trim(),
        taluk: "",
        district: districtSelect.value,
      };
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runVillageSearch, 180);
    });

    districtSelect.addEventListener("change", () => {
      if (villageInput.value.trim().length >= 1 || districtSelect.value) {
        runVillageSearch();
      }
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".autocomplete-wrap")) {
        autocompleteList.classList.remove("open");
      }
    });

    async function syncNearestVillageForPin(lat, lng) {
      const nearest = await Store.getNearestVillage(lat, lng);
      if (nearest && (!villageInput.value.trim() || selectedVillage.name === nearest.name || !selectedVillage.taluk)) {
        applySelectedVillage(nearest, { panMap: false, overwriteGp: !gpInput.value.trim() });
      }
    }

    const pickerMap = MapUtils.createPickerMap("submitPickerMap", null, null, (lat, lng) => {
      updateCoordsUi(lat, lng);
      gpsStatusMsg.textContent =
        "Map pin updated. Drag the pin onto the exact house/street or edit the address above.";
      syncNearestVillageForPin(lat, lng);
    });

    const detectGpsBtn = document.getElementById("detectGpsBtn");
    detectGpsBtn.addEventListener("click", () => {
      if (!navigator.geolocation) {
        gpsStatusMsg.textContent =
          "Geolocation is not supported by this browser. Search your village above, click on the map, or enter the street address manually.";
        Auth.showToast("Geolocation unavailable — use village search or manual address.", "warning");
        return;
      }

      detectGpsBtn.disabled = true;
      detectGpsBtn.textContent = "Detecting GPS...";
      gpsStatusMsg.textContent = "Requesting browser location permission...";

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          detectGpsBtn.disabled = false;
          detectGpsBtn.textContent = "Use My GPS Location";
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          updateCoordsUi(lat, lng);
          if (pickerMap) pickerMap.setCoordinates(lat, lng, 18);
          await syncNearestVillageForPin(lat, lng);
          gpsStatusMsg.textContent =
            "GPS coordinates captured! Inspect the Satellite view and verify the village, Gram Panchayat, and address.";
          Auth.showToast("GPS coordinates captured.", "success");
        },
        (err) => {
          detectGpsBtn.disabled = false;
          detectGpsBtn.textContent = "Use My GPS Location";
          let reason = "Unable to retrieve GPS location.";
          if (err.code === 1) reason = "Location permission denied.";
          if (err.code === 2) reason = "Location signal unavailable.";
          if (err.code === 3) reason = "Location request timed out.";
          gpsStatusMsg.textContent =
            reason + " You can click on the map or enter your street/area address manually.";
          Auth.showToast(reason + " Manual address entry remains available.", "warning");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });

    document.getElementById("clearGpsBtn").addEventListener("click", () => {
      updateCoordsUi(null, null);
      if (pickerMap && pickerMap.clearMarker) pickerMap.clearMarker();
      gpsStatusMsg.textContent = "Map pin cleared. Complaint will use your manual street address.";
    });

    function handleSelectedFile(file) {
      setFieldError("cmpPhotoFile", "errCmpPhoto", "");
      if (!file) return;

      const allowed = ["image/jpeg", "image/png", "image/webp"];
      if (!allowed.includes(file.type)) {
        setFieldError("cmpPhotoFile", "errCmpPhoto", "Please select a JPG, PNG, or WebP image.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setFieldError("cmpPhotoFile", "errCmpPhoto", "Image size must be 5 MB or less.");
        return;
      }

      selectedPhotoFile = file;
      const reader = new FileReader();
      reader.onload = (ev) => {
        document.getElementById("photoPreviewImg").src = ev.target.result;
        document.getElementById("photoFileName").textContent = file.name;
        document.getElementById("photoPreviewWrap").classList.add("visible");
      };
      reader.readAsDataURL(file);
    }

    document.getElementById("cmpPhotoFile").addEventListener("change", (e) => {
      handleSelectedFile(e.target.files[0]);
    });
    document.getElementById("cmpCameraFile").addEventListener("change", (e) => {
      handleSelectedFile(e.target.files[0]);
    });
    document.getElementById("removePhotoBtn").addEventListener("click", () => {
      selectedPhotoFile = null;
      document.getElementById("cmpPhotoFile").value = "";
      document.getElementById("cmpCameraFile").value = "";
      document.getElementById("photoPreviewWrap").classList.remove("visible");
    });

    const form = document.getElementById("submitComplaintForm");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showInlineAlert("submitAlert", "");

      const category = catSelect.value;
      const villageName = villageInput.value.trim();
      const gramPanchayat = gpInput.value.trim();
      const title = document.getElementById("cmpTitle").value.trim();
      const description = document.getElementById("cmpDescription").value.trim();
      const address = addressInput.value.trim();

      let valid = true;

      if (!category) {
        setFieldError("cmpCategory", "errCmpCategory", "Select an issue category.");
        valid = false;
      } else {
        setFieldError("cmpCategory", "errCmpCategory", "");
      }

      if (villageName.length < 2) {
        setFieldError("cmpVillageSearch", "errCmpVillage", "Search and select or enter your Karnataka village.");
        valid = false;
      } else {
        setFieldError("cmpVillageSearch", "errCmpVillage", "");
      }

      if (gramPanchayat.length < 3) {
        setFieldError("cmpGramPanchayat", "errCmpOffice", "Enter or select the Gram Panchayat / local office.");
        valid = false;
      } else {
        setFieldError("cmpGramPanchayat", "errCmpOffice", "");
      }

      if (title.length < 5) {
        setFieldError("cmpTitle", "errCmpTitle", "Enter a short title (at least 5 characters).");
        valid = false;
      } else {
        setFieldError("cmpTitle", "errCmpTitle", "");
      }

      if (description.length < 15) {
        setFieldError(
          "cmpDescription",
          "errCmpDescription",
          "Provide a clear description (at least 15 characters)."
        );
        valid = false;
      } else {
        setFieldError("cmpDescription", "errCmpDescription", "");
      }

      if (address.length < 5) {
        setFieldError(
          "cmpAddress",
          "errCmpAddress",
          "Enter a readable street, landmark, or area address."
        );
        valid = false;
      } else {
        setFieldError("cmpAddress", "errCmpAddress", "");
      }

      if (!valid) {
        showInlineAlert("submitAlert", "Please fill in all mandatory complaint fields.");
        return;
      }

      const confirmed = await Auth.showConfirmModal({
        title: "Confirm Complaint Submission",
        message: `Submit "${title}" under ${category} to ${gramPanchayat}?`,
        confirmText: "Submit Complaint",
        confirmClass: "btn-primary",
      });
      if (!confirmed) return;

      const btn = document.getElementById("submitComplaintBtn");
      btn.disabled = true;
      btn.textContent = "Submitting...";

      const res = await Store.createComplaint({
        category,
        district: selectedVillage.district || districtSelect.value || "",
        taluk: selectedVillage.taluk || "",
        village: villageName,
        gram_panchayat: gramPanchayat,
        title,
        description,
        photoFile: selectedPhotoFile,
        address,
        latitude: selectedLat,
        longitude: selectedLng,
      });

      if (!res.ok) {
        btn.disabled = false;
        btn.textContent = "Review & Submit Complaint";
        showInlineAlert("submitAlert", res.error);
        return;
      }

      Auth.showToast(
        "Complaint registered! Reference ID: " + res.complaint.reference_id,
        "success"
      );
      global.location.href =
        "complaint-detail.html?id=" + encodeURIComponent(res.complaint.id) + "&submitted=1";
    });
  }

  /* ========================================================================
     7. Complaint Detail & Tracking Page
     ======================================================================== */
  async function initComplaintDetail() {
    const user = await Auth.requireRole();
    if (!user) return;

    Auth.renderHeader(
      user.role === "authority" ? "authority-dashboard" : "citizen-dashboard",
      user
    );
    Auth.renderFooter();

    const backLink = document.getElementById("detailBackLink");
    backLink.href =
      user.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html";
    backLink.textContent =
      user.role === "authority" ? "← Back to Authority Console" : "← Back to Dashboard";

    const idParam = Auth.getQueryParam("id");
    const cmp = idParam ? await Store.getComplaintById(idParam) : null;

    if (!cmp) {
      document.getElementById("detailTitle").textContent = "Access Restricted or Not Found";
      document.getElementById("detailNotFound").classList.remove("hidden");
      return;
    }

    if (Auth.getQueryParam("submitted") === "1") {
      showInlineAlert(
        "detailBannerHost",
        `Your complaint has been saved in the database with Reference ID ${cmp.reference_id}. Track status updates below.`,
        "success"
      );
    }

    document.getElementById("detailMainGrid").classList.remove("hidden");
    document.getElementById("detailRefBadge").textContent = cmp.reference_id;
    const statusBadge = document.getElementById("detailStatusBadge");
    statusBadge.textContent = cmp.status;
    statusBadge.className = "status-badge " + Auth.statusClass(cmp.status);

    document.getElementById("detailCategoryChip").textContent = cmp.category;
    document.getElementById("detailTitle").textContent = cmp.title;
    document.getElementById("detailMetaLine").textContent =
      user.role === "authority"
        ? `Submitted by ${cmp.citizen_name} (${cmp.citizen_phone}) on ${Auth.formatDateTime(cmp.created_at)}`
        : `Submitted on ${Auth.formatDateTime(cmp.created_at)}`;

    document.getElementById("detailDescription").textContent = cmp.description;
    document.getElementById("detailOffice").textContent =
      cmp.gram_panchayat || cmp.local_office || "Karnataka Gram Panchayat";
    const areaParts = [
      cmp.village,
      cmp.taluk ? `${cmp.taluk} Taluk` : "",
      cmp.district ? `${cmp.district} Dist.` : "",
    ].filter(Boolean);
    document.getElementById("detailVillageArea").textContent =
      areaParts.length > 0 ? areaParts.join(", ") : "Shivamogga, Karnataka";
    document.getElementById("detailWorker").textContent =
      cmp.assigned_worker || "Not yet assigned";
    document.getElementById("detailCreatedAt").textContent =
      "Submitted: " + Auth.formatDateTime(cmp.created_at);
    document.getElementById("detailUpdatedAt").textContent =
      "Updated: " + Auth.formatDateTime(cmp.updated_at);

    const photoHost = document.getElementById("detailPhotoHost");
    if (cmp.image_url) {
      const resolvedImgUrl = Store.resolveAssetUrl(cmp.image_url);
      photoHost.innerHTML = `
        <img src="${Auth.escapeHtml(resolvedImgUrl)}" alt="Uploaded evidence for ${Auth.escapeHtml(cmp.reference_id)}" class="complaint-photo-full" />
      `;
    } else {
      photoHost.innerHTML =
        '<div class="text-sm text-muted">No photo was attached to this complaint.</div>';
    }

    document.getElementById("detailAddress").textContent = cmp.address;
    const hasCoords = typeof cmp.latitude === "number" && typeof cmp.longitude === "number";
    document.getElementById("detailCoordsText").textContent = hasCoords
      ? `Coordinates: ${cmp.latitude.toFixed(5)}, ${cmp.longitude.toFixed(5)}`
      : "Coordinates: Not provided (Manual address entry)";

    const svActions = document.getElementById("detailStreetViewActions");
    if (hasCoords && svActions) {
      document.getElementById("detailStreetViewLink").href = MapUtils.buildStreetViewUrl(
        cmp.latitude,
        cmp.longitude
      );
      document.getElementById("detailSatExternalLink").href = MapUtils.buildSatelliteMapsUrl(
        cmp.latitude,
        cmp.longitude
      );
      svActions.classList.remove("hidden");
    } else if (svActions) {
      svActions.classList.add("hidden");
    }

    MapUtils.renderSingleComplaintMap(
      "detailMapBox",
      cmp.latitude,
      cmp.longitude,
      cmp.reference_id + ": " + cmp.title,
      cmp.address
    );

    renderTimeline(document.getElementById("detailTimeline"), cmp.updates);
  }

  /* ========================================================================
     8. Authority Dashboard & Complaint Management Page
     ======================================================================== */
  async function initAuthorityDashboard() {
    const user = await Auth.requireRole("authority");
    if (!user) return;

    Auth.renderHeader("authority-dashboard", user);
    Auth.renderFooter();

    document.getElementById("authorityOfficerSubtitle").textContent =
      `Signed in as ${user.full_name} • Shivamogga Municipal Console`;

    const catFilter = document.getElementById("authCategoryFilter");
    Store.CATEGORIES.forEach((cat) => {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = cat;
      catFilter.appendChild(opt);
    });

    const presetWorker = document.getElementById("authPresetWorker");
    Store.MUNICIPAL_TEAMS.forEach((team) => {
      const opt = document.createElement("option");
      opt.value = team;
      opt.textContent = team;
      presetWorker.appendChild(opt);
    });

    const searchInput = document.getElementById("authSearchInput");
    const statusFilter = document.getElementById("authStatusFilter");
    const resetBtn = document.getElementById("authResetFiltersBtn");

    const tabList = document.getElementById("tabListView");
    const tabMap = document.getElementById("tabMapView");
    const listPanel = document.getElementById("authorityListPanel");
    const mapPanel = document.getElementById("authorityMapPanel");

    const overviewMap = MapUtils.createMultiComplaintMap("authorityOverviewMap");
    let allComplaintsCache = await Store.getComplaints();
    let activeComplaintId = null;

    function getFilteredComplaints() {
      const q = searchInput.value.trim().toLowerCase();
      const st = statusFilter.value;
      const cat = catFilter.value;

      return allComplaintsCache.filter((c) => {
        if (st && c.status !== st) return false;
        if (cat && c.category !== cat) return false;
        if (
          q &&
          !c.reference_id.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !c.address.toLowerCase().includes(q) &&
          !(c.village || "").toLowerCase().includes(q) &&
          !(c.taluk || "").toLowerCase().includes(q) &&
          !(c.district || "").toLowerCase().includes(q) &&
          !(c.gram_panchayat || "").toLowerCase().includes(q) &&
          !(c.citizen_name || "").toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
    }

    function refreshSummaryAndBanner() {
      const all = allComplaintsCache;
      const pendingCount = all.filter((c) => c.status === "Pending").length;

      document.getElementById("authStatTotal").textContent = all.length;
      document.getElementById("authStatPending").textContent = pendingCount;
      document.getElementById("authStatAssigned").textContent = all.filter(
        (c) => c.status === "Assigned"
      ).length;
      document.getElementById("authStatProgress").textContent = all.filter(
        (c) => c.status === "In Progress"
      ).length;
      document.getElementById("authStatResolved").textContent = all.filter(
        (c) => c.status === "Resolved"
      ).length;

      const bannerHost = document.getElementById("authorityNewIncomingBanner");
      if (pendingCount > 0) {
        bannerHost.innerHTML = `
          <div class="alert alert-warning flex-between">
            <span><strong>New Incoming Queue:</strong> ${pendingCount} complaint${pendingCount === 1 ? " is" : "s are"} currently <strong>Pending</strong> triage and worker assignment.</span>
            <button type="button" id="filterPendingQuickBtn" class="btn btn-secondary btn-sm">Show Pending Only</button>
          </div>
        `;
        document.getElementById("filterPendingQuickBtn").addEventListener("click", () => {
          statusFilter.value = "Pending";
          renderAllViews();
        });
      } else {
        bannerHost.innerHTML = "";
      }
    }

    async function openInspectModal(complaintId) {
      const cmp = await Store.getComplaintById(complaintId);
      if (!cmp) {
        Auth.showToast("Unable to load complaint details.", "error");
        return;
      }

      activeComplaintId = cmp.id;
      document.getElementById("modalCmpRef").textContent = cmp.reference_id;
      const badge = document.getElementById("modalCmpStatusBadge");
      badge.textContent = cmp.status;
      badge.className = "status-badge " + Auth.statusClass(cmp.status);

      document.getElementById("modalCmpTitle").textContent = cmp.title;
      document.getElementById("modalCmpCategory").textContent = cmp.category;
      document.getElementById("modalCmpDate").textContent =
        "Submitted " + Auth.formatDateTime(cmp.created_at);
      document.getElementById("modalCmpDesc").textContent = cmp.description;
      document.getElementById("modalCmpCitizen").textContent = cmp.citizen_name;
      document.getElementById("modalCmpContact").textContent =
        `${cmp.citizen_phone} • ${cmp.citizen_email}`;
      const modalAreaParts = [
        cmp.village,
        cmp.taluk ? `${cmp.taluk} Taluk` : "",
        cmp.district ? `${cmp.district} Dist.` : "",
      ].filter(Boolean);
      document.getElementById("modalCmpVillageArea").textContent =
        modalAreaParts.length > 0 ? modalAreaParts.join(", ") : "Shivamogga, Karnataka";
      document.getElementById("modalCmpOffice").textContent =
        cmp.gram_panchayat || cmp.local_office || "Karnataka";
      document.getElementById("modalCmpAddress").textContent = cmp.address;

      const hasCoords = typeof cmp.latitude === "number" && typeof cmp.longitude === "number";
      document.getElementById("modalCmpCoords").textContent = hasCoords
        ? `${cmp.latitude.toFixed(5)}, ${cmp.longitude.toFixed(5)}`
        : "Manual address only (no GPS coordinates)";

      const modalSvHost = document.getElementById("modalStreetViewHost");
      if (hasCoords && modalSvHost) {
        document.getElementById("modalStreetViewLink").href = MapUtils.buildStreetViewUrl(
          cmp.latitude,
          cmp.longitude
        );
        document.getElementById("modalSatExternalLink").href = MapUtils.buildSatelliteMapsUrl(
          cmp.latitude,
          cmp.longitude
        );
        modalSvHost.classList.remove("hidden");
      } else if (modalSvHost) {
        modalSvHost.classList.add("hidden");
      }

      const photoHost = document.getElementById("modalCmpPhotoHost");
      if (cmp.image_url) {
        const resolvedImgUrl = Store.resolveAssetUrl(cmp.image_url);
        photoHost.innerHTML = `<img src="${Auth.escapeHtml(resolvedImgUrl)}" alt="Complaint evidence photo" class="complaint-photo-full" />`;
      } else {
        photoHost.innerHTML =
          '<div class="text-sm text-muted" style="padding:0.75rem;background:#f8fafc;border:1px solid var(--border-color);border-radius:6px;">No photo uploaded by citizen.</div>';
      }

      renderTimeline(document.getElementById("modalCmpTimeline"), cmp.updates);

      document.getElementById("authGramPanchayat").value =
        cmp.gram_panchayat || cmp.local_office || "";
      presetWorker.value = Store.MUNICIPAL_TEAMS.includes(cmp.assigned_worker)
        ? cmp.assigned_worker
        : "";
      document.getElementById("authCustomWorker").value = cmp.assigned_worker || "";
      document.getElementById("authNewStatus").value = cmp.status;
      document.getElementById("authProgressNote").value = "";
      showInlineAlert("modalManageError", "");

      document.getElementById("modalFullPageLink").href =
        "complaint-detail.html?id=" + encodeURIComponent(cmp.id);

      document.getElementById("authorityInspectModal").classList.add("open");
    }

    function closeInspectModal() {
      document.getElementById("authorityInspectModal").classList.remove("open");
      activeComplaintId = null;
    }

    function renderAllViews() {
      refreshSummaryAndBanner();
      const filtered = getFilteredComplaints();

      document.getElementById("authCountCaption").textContent =
        filtered.length + (filtered.length === 1 ? " record" : " records");

      const tableHost = document.getElementById("authComplaintsTableHost");
      if (filtered.length === 0) {
        tableHost.innerHTML = `
          <div class="empty-state">
            <h3>No complaints match your filters</h3>
            <p>Try clearing the search query or selecting All Statuses.</p>
          </div>
        `;
      } else {
        const rows = filtered
          .map((c) => {
            const workerHtml = c.assigned_worker
              ? Auth.escapeHtml(c.assigned_worker)
              : '<span class="text-muted">Unassigned</span>';
            return `
              <tr>
                <td><span class="ref-code">${Auth.escapeHtml(c.reference_id)}</span></td>
                <td>
                  <div class="fw-600">${Auth.escapeHtml(c.title)}</div>
                  <div class="text-sm text-muted">${Auth.escapeHtml(c.address)}</div>
                </td>
                <td class="text-sm">
                  <div class="fw-600">${Auth.escapeHtml(c.citizen_name)}</div>
                  <div class="text-muted">${Auth.escapeHtml(c.citizen_phone)}</div>
                </td>
                <td><span class="category-chip">${Auth.escapeHtml(c.category)}</span></td>
                <td><span class="status-badge ${Auth.statusClass(c.status)}">${Auth.escapeHtml(c.status)}</span></td>
                <td class="text-sm">${workerHtml}</td>
                <td class="text-sm text-muted">${Auth.escapeHtml(Auth.formatDateTime(c.created_at))}</td>
                <td>
                  <button type="button" class="btn btn-primary btn-sm" data-inspect-id="${Auth.escapeHtml(c.id)}">
                    Inspect / Manage
                  </button>
                </td>
              </tr>
            `;
          })
          .join("");

        tableHost.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Ref ID</th>
                  <th>Issue &amp; Location</th>
                  <th>Citizen</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Assigned Team</th>
                  <th>Submitted</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        `;

        tableHost.querySelectorAll("[data-inspect-id]").forEach((btn) => {
          btn.addEventListener("click", () => {
            openInspectModal(btn.getAttribute("data-inspect-id"));
          });
        });
      }

      if (overviewMap) {
        overviewMap.updateMarkers(filtered, openInspectModal);
      }

      const noGps = filtered.filter(
        (c) => typeof c.latitude !== "number" || typeof c.longitude !== "number"
      );
      const fallbackHost = document.getElementById("noGpsFallbackList");
      if (noGps.length === 0) {
        fallbackHost.innerHTML =
          '<div class="text-sm text-muted">All filtered complaints include GPS coordinates and are plotted on the map above.</div>';
      } else {
        fallbackHost.innerHTML = noGps
          .map(
            (c) => `
            <div class="notif-item" style="margin-bottom:0.5rem;">
              <div>
                <span class="ref-code">${Auth.escapeHtml(c.reference_id)}</span>
                <span class="status-badge ${Auth.statusClass(c.status)}" style="margin-left:0.35rem;">${Auth.escapeHtml(c.status)}</span>
                <p class="mt-1 mb-0"><strong>${Auth.escapeHtml(c.title)}</strong> — ${Auth.escapeHtml(c.address)}</p>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-fallback-open="${Auth.escapeHtml(c.id)}">Inspect</button>
            </div>
          `
          )
          .join("");

        fallbackHost.querySelectorAll("[data-fallback-open]").forEach((btn) => {
          btn.addEventListener("click", () => {
            openInspectModal(btn.getAttribute("data-fallback-open"));
          });
        });
      }
    }

    tabList.addEventListener("click", () => {
      tabList.classList.add("active");
      tabMap.classList.remove("active");
      tabList.setAttribute("aria-selected", "true");
      tabMap.setAttribute("aria-selected", "false");
      listPanel.classList.remove("hidden");
      mapPanel.classList.add("hidden");
    });

    tabMap.addEventListener("click", () => {
      tabMap.classList.add("active");
      tabList.classList.remove("active");
      tabMap.setAttribute("aria-selected", "true");
      tabList.setAttribute("aria-selected", "false");
      mapPanel.classList.remove("hidden");
      listPanel.classList.add("hidden");
      if (overviewMap) overviewMap.invalidateSize();
    });

    searchInput.addEventListener("input", renderAllViews);
    statusFilter.addEventListener("change", renderAllViews);
    catFilter.addEventListener("change", renderAllViews);
    resetBtn.addEventListener("click", () => {
      searchInput.value = "";
      statusFilter.value = "";
      catFilter.value = "";
      renderAllViews();
    });

    presetWorker.addEventListener("change", () => {
      if (presetWorker.value) {
        document.getElementById("authCustomWorker").value = presetWorker.value;
        const statusSel = document.getElementById("authNewStatus");
        if (statusSel.value === "Pending") {
          statusSel.value = "Assigned";
        }
      }
    });

    document.getElementById("authorityManageForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!activeComplaintId) return;

      const currentCmp = allComplaintsCache.find((c) => String(c.id) === String(activeComplaintId));
      const gramPanchayat = document.getElementById("authGramPanchayat").value.trim();
      const assignedWorker = document.getElementById("authCustomWorker").value.trim();
      const newStatus = document.getElementById("authNewStatus").value;
      const note = document.getElementById("authProgressNote").value.trim();

      if ((newStatus === "Assigned" || newStatus === "In Progress") && !assignedWorker) {
        showInlineAlert(
          "modalManageError",
          "Please assign a worker or municipal team when setting status to Assigned or In Progress."
        );
        return;
      }

      if (newStatus === "Resolved") {
        const refLabel = currentCmp ? currentCmp.reference_id : "this complaint";
        const confirmed = await Auth.showConfirmModal({
          title: "Confirm Resolution",
          message: `Mark ${refLabel} as Resolved? The citizen will see this update on their dashboard.`,
          confirmText: "Mark Resolved",
          confirmClass: "btn-teal",
        });
        if (!confirmed) return;
      }

      const saveBtn = document.getElementById("saveManageBtn");
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving...";

      const res = await Store.assignAndUpdateComplaint(activeComplaintId, {
        gramPanchayat,
        assignedWorker,
        newStatus,
        note,
      });

      saveBtn.disabled = false;
      saveBtn.textContent = "Save Assignment & Status Update";

      if (!res.ok) {
        showInlineAlert("modalManageError", res.error);
        return;
      }

      Auth.showToast(
        `${res.complaint.reference_id} updated to ${res.complaint.status}.`,
        "success"
      );
      allComplaintsCache = await Store.getComplaints();
      await openInspectModal(activeComplaintId);
      renderAllViews();
    });

    document.getElementById("closeInspectModalX").addEventListener("click", closeInspectModal);
    document.getElementById("closeInspectModalBtn").addEventListener("click", closeInspectModal);
    document.getElementById("authorityInspectModal").addEventListener("click", (e) => {
      if (e.target.id === "authorityInspectModal") closeInspectModal();
    });

    renderAllViews();
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */
  document.addEventListener("DOMContentLoaded", () => {
    const page = document.body.getAttribute("data-page");
    switch (page) {
      case "landing":
        initLanding();
        break;
      case "citizen-register":
        initCitizenRegister();
        break;
      case "citizen-login":
        initCitizenLogin();
        break;
      case "authority-login":
        initAuthorityLogin();
        break;
      case "citizen-dashboard":
        initCitizenDashboard();
        break;
      case "submit-complaint":
        initSubmitComplaint();
        break;
      case "complaint-detail":
        initComplaintDetail();
        break;
      case "authority-dashboard":
        initAuthorityDashboard();
        break;
      default:
        break;
    }
  });
})(window);
