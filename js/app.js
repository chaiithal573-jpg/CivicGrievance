/**
 * Main Application Controller for CivicPulse Shivamogga Frontend
 * Initializes page-specific behaviors based on <body data-page="...">.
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
  function initLanding() {
    Auth.renderHeader("home");
    Auth.renderFooter();

    const notice = Auth.getQueryParam("notice");
    if (notice === "logged_out") {
      showInlineAlert("landingNoticeHost", "You have signed out cleanly.", "info");
    }

    const user = Auth.getSession();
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

    const resetBtn = document.getElementById("resetDemoBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        const ok = await Auth.showConfirmModal({
          title: "Reset Demo Data",
          message:
            "This restores the initial seeded Shivamogga complaints, citizen accounts, and authority account, and signs out your active session.",
          confirmText: "Reset Data",
          confirmClass: "btn-danger",
        });
        if (!ok) return;
        Store.resetDemoData();
        Auth.clearSession();
        Auth.showToast("Seeded Shivamogga demo data has been restored.", "success");
        setTimeout(() => global.location.reload(), 600);
      });
    }
  }

  /* ========================================================================
     2. Citizen Registration Page
     ======================================================================== */
  function initCitizenRegister() {
    Auth.renderHeader("citizen-register");
    Auth.renderFooter();
    wirePasswordToggles();

    const existing = Auth.getSession();
    if (existing) {
      global.location.replace(
        existing.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html"
      );
      return;
    }

    const form = document.getElementById("citizenRegisterForm");
    if (!form) return;

    form.addEventListener("submit", (e) => {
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

      const res = Store.registerCitizen({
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
  function initCitizenLogin() {
    Auth.renderHeader("citizen-login");
    Auth.renderFooter();
    wirePasswordToggles();

    const existing = Auth.getSession();
    if (existing) {
      global.location.replace(
        existing.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html"
      );
      return;
    }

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

    form.addEventListener("submit", (e) => {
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

      const res = Store.authenticate(identifier, pw, "citizen");
      if (!res.ok) {
        showInlineAlert("citizenLoginAlert", res.error);
        return;
      }

      Auth.setSession(res.user);
      Auth.showToast("Welcome back, " + res.user.full_name + "!", "success");
      global.location.href = "citizen-dashboard.html";
    });
  }

  /* ========================================================================
     4. Authority Login Page
     ======================================================================== */
  function initAuthorityLogin() {
    Auth.renderHeader("authority-login");
    Auth.renderFooter();
    wirePasswordToggles();

    const existing = Auth.getSession();
    if (existing) {
      global.location.replace(
        existing.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html"
      );
      return;
    }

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

    form.addEventListener("submit", (e) => {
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

      const res = Store.authenticate(identifier, pw, "authority");
      if (!res.ok) {
        showInlineAlert("authorityLoginAlert", res.error);
        return;
      }

      Auth.setSession(res.user);
      Auth.showToast("Signed in to Authority Console.", "success");
      global.location.href = "authority-dashboard.html";
    });
  }

  /* ========================================================================
     5. Citizen Dashboard Page
     ======================================================================== */
  function initCitizenDashboard() {
    const user = Auth.requireRole("citizen");
    if (!user) return;

    Auth.renderHeader("citizen-dashboard");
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

    // Populate category filter
    const catSelect = document.getElementById("citCategoryFilter");
    Store.CATEGORIES.forEach((cat) => {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = cat;
      catSelect.appendChild(opt);
    });

    const allMyComplaints = Store.getComplaintsForCitizen(user.id);

    // Populate summary cards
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

    function renderNotifications() {
      const notifs = Store.getNotificationsForUser(user.id);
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
        link.addEventListener("click", () => {
          Store.markNotificationRead(link.getAttribute("data-read-notif"));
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

    document.getElementById("markAllReadBtn").addEventListener("click", () => {
      Store.markAllNotificationsRead(user.id);
      renderNotifications();
      Auth.showToast("All notifications marked as read.", "info");
    });

    renderComplaintsTable();
    renderNotifications();
  }

  /* ========================================================================
     6. Submit Complaint Page
     ======================================================================== */
  function initSubmitComplaint() {
    const user = Auth.requireRole("citizen");
    if (!user) return;

    Auth.renderHeader("submit-complaint");
    Auth.renderFooter();

    const catSelect = document.getElementById("cmpCategory");
    Store.CATEGORIES.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = c;
      catSelect.appendChild(opt);
    });

    const officeSelect = document.getElementById("cmpOffice");
    Store.LOCAL_OFFICES.forEach((office) => {
      const opt = document.createElement("option");
      opt.value = office;
      opt.textContent = office;
      officeSelect.appendChild(opt);
    });

    let selectedLat = null;
    let selectedLng = null;
    let imageDataUrl = "";
    let imageFileName = "";

    const coordsDisplay = document.getElementById("coordsDisplay");
    const gpsStatusMsg = document.getElementById("gpsStatusMsg");

    function updateCoordsUi(lat, lng) {
      if (typeof lat === "number" && typeof lng === "number") {
        selectedLat = Number(lat.toFixed(6));
        selectedLng = Number(lng.toFixed(6));
        coordsDisplay.textContent = `${selectedLat}, ${selectedLng}`;
      } else {
        selectedLat = null;
        selectedLng = null;
        coordsDisplay.textContent = "None (Manual address only)";
      }
    }

    const pickerMap = MapUtils.createPickerMap("submitPickerMap", null, null, (lat, lng) => {
      updateCoordsUi(lat, lng);
      gpsStatusMsg.textContent =
        "Map pin updated. Drag the pin to fine-tune or enter additional street details above.";
    });

    // GPS Detection
    const detectGpsBtn = document.getElementById("detectGpsBtn");
    detectGpsBtn.addEventListener("click", () => {
      if (!navigator.geolocation) {
        gpsStatusMsg.textContent =
          "Geolocation is not supported by this browser. Please click on the map or enter the street address manually.";
        Auth.showToast("Geolocation unavailable — use map click or manual address.", "warning");
        return;
      }

      detectGpsBtn.disabled = true;
      detectGpsBtn.textContent = "Detecting GPS...";
      gpsStatusMsg.textContent = "Requesting browser location permission...";

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          detectGpsBtn.disabled = false;
          detectGpsBtn.textContent = "Use My GPS Location";
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          updateCoordsUi(lat, lng);
          if (pickerMap) pickerMap.setCoordinates(lat, lng);
          gpsStatusMsg.textContent =
            "GPS coordinates captured! Please verify the readable street/area address above.";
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

    // Image Upload & Resize Helper (keeps localStorage lean while preserving crisp preview)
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

      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1000;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          imageDataUrl = canvas.toDataURL("image/jpeg", 0.78);
          imageFileName = file.name;

          document.getElementById("photoPreviewImg").src = imageDataUrl;
          document.getElementById("photoFileName").textContent = file.name;
          document.getElementById("photoPreviewWrap").classList.add("visible");
        };
        img.src = ev.target.result;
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
      imageDataUrl = "";
      imageFileName = "";
      document.getElementById("cmpPhotoFile").value = "";
      document.getElementById("cmpCameraFile").value = "";
      document.getElementById("photoPreviewWrap").classList.remove("visible");
    });

    // Form Submission with Confirmation
    const form = document.getElementById("submitComplaintForm");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showInlineAlert("submitAlert", "");

      const category = catSelect.value;
      const office = officeSelect.value;
      const title = document.getElementById("cmpTitle").value.trim();
      const description = document.getElementById("cmpDescription").value.trim();
      const address = document.getElementById("cmpAddress").value.trim();

      let valid = true;

      if (!category) {
        setFieldError("cmpCategory", "errCmpCategory", "Select an issue category.");
        valid = false;
      } else {
        setFieldError("cmpCategory", "errCmpCategory", "");
      }

      if (!office) {
        setFieldError("cmpOffice", "errCmpOffice", "Select a local ward or office.");
        valid = false;
      } else {
        setFieldError("cmpOffice", "errCmpOffice", "");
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
        message: `Submit "${title}" under ${category} for ${office}?`,
        confirmText: "Submit Complaint",
        confirmClass: "btn-primary",
      });
      if (!confirmed) return;

      const btn = document.getElementById("submitComplaintBtn");
      btn.disabled = true;
      btn.textContent = "Submitting...";

      const res = Store.createComplaint(user.id, {
        category,
        local_office: office,
        title,
        description,
        image_data: imageDataUrl,
        image_name: imageFileName,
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
  function initComplaintDetail() {
    const user = Auth.getSession();
    if (!user) {
      global.location.replace("citizen-login.html?notice=auth_required");
      return;
    }

    Auth.renderHeader(user.role === "authority" ? "authority-dashboard" : "citizen-dashboard");
    Auth.renderFooter();

    const backLink = document.getElementById("detailBackLink");
    backLink.href =
      user.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html";
    backLink.textContent =
      user.role === "authority" ? "← Back to Authority Console" : "← Back to Dashboard";

    const idParam = Auth.getQueryParam("id");
    const cmp = idParam ? Store.getComplaintById(idParam) : null;

    // Enforce citizen isolation (citizens can view ONLY their own complaints)
    const allowed =
      cmp && (user.role === "authority" || cmp.user_id === user.id);

    if (!allowed) {
      document.getElementById("detailTitle").textContent = "Access Restricted or Not Found";
      document.getElementById("detailNotFound").classList.remove("hidden");
      return;
    }

    if (Auth.getQueryParam("submitted") === "1") {
      showInlineAlert(
        "detailBannerHost",
        `Your complaint has been saved with Reference ID ${cmp.reference_id}. Track status updates below.`,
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
    document.getElementById("detailOffice").textContent = cmp.local_office || "Shivamogga Ward";
    document.getElementById("detailWorker").textContent =
      cmp.assigned_worker || "Not yet assigned";
    document.getElementById("detailCreatedAt").textContent = Auth.formatDateTime(cmp.created_at);
    document.getElementById("detailUpdatedAt").textContent = Auth.formatDateTime(cmp.updated_at);

    const photoHost = document.getElementById("detailPhotoHost");
    if (cmp.image_data) {
      photoHost.innerHTML = `
        <img src="${cmp.image_data}" alt="Uploaded evidence for ${Auth.escapeHtml(cmp.reference_id)}" class="complaint-photo-full" />
        <p class="text-sm text-muted mt-1 mb-0">File: ${Auth.escapeHtml(cmp.image_name || "complaint-photo.jpg")}</p>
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
  function initAuthorityDashboard() {
    const user = Auth.requireRole("authority");
    if (!user) return;

    Auth.renderHeader("authority-dashboard");
    Auth.renderFooter();

    document.getElementById("authorityOfficerSubtitle").textContent =
      `Signed in as ${user.full_name} • Shivamogga Municipal Prototype`;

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
    let activeComplaintId = null;

    function getFilteredComplaints() {
      const all = Store.getAllComplaints();
      const q = searchInput.value.trim().toLowerCase();
      const st = statusFilter.value;
      const cat = catFilter.value;

      return all.filter((c) => {
        if (st && c.status !== st) return false;
        if (cat && c.category !== cat) return false;
        if (
          q &&
          !c.reference_id.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !c.address.toLowerCase().includes(q) &&
          !c.citizen_name.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
    }

    function refreshSummaryAndBanner() {
      const all = Store.getAllComplaints();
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

    function openInspectModal(complaintId) {
      const cmp = Store.getComplaintById(complaintId);
      if (!cmp) return;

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
      document.getElementById("modalCmpOffice").textContent = cmp.local_office || "Shivamogga";
      document.getElementById("modalCmpAddress").textContent = cmp.address;

      const hasCoords = typeof cmp.latitude === "number" && typeof cmp.longitude === "number";
      document.getElementById("modalCmpCoords").textContent = hasCoords
        ? `${cmp.latitude.toFixed(5)}, ${cmp.longitude.toFixed(5)}`
        : "Manual address only (no GPS coordinates)";

      const photoHost = document.getElementById("modalCmpPhotoHost");
      if (cmp.image_data) {
        photoHost.innerHTML = `<img src="${cmp.image_data}" alt="Complaint evidence photo" class="complaint-photo-full" />`;
      } else {
        photoHost.innerHTML =
          '<div class="text-sm text-muted" style="padding:0.75rem;background:#f8fafc;border:1px solid var(--border-color);border-radius:6px;">No photo uploaded by citizen.</div>';
      }

      renderTimeline(document.getElementById("modalCmpTimeline"), cmp.updates);

      // Populate form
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

      // Update Map Markers & No-GPS Fallback List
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

    // Tab switching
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

    // Filters
    searchInput.addEventListener("input", renderAllViews);
    statusFilter.addEventListener("change", renderAllViews);
    catFilter.addEventListener("change", renderAllViews);
    resetBtn.addEventListener("click", () => {
      searchInput.value = "";
      statusFilter.value = "";
      catFilter.value = "";
      renderAllViews();
    });

    // Worker preset sync + smart status suggestion
    presetWorker.addEventListener("change", () => {
      if (presetWorker.value) {
        document.getElementById("authCustomWorker").value = presetWorker.value;
        const statusSel = document.getElementById("authNewStatus");
        if (statusSel.value === "Pending") {
          statusSel.value = "Assigned";
        }
      }
    });

    // Save assignment & status update
    document.getElementById("authorityManageForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!activeComplaintId) return;

      const currentCmp = Store.getComplaintById(activeComplaintId);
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
        const confirmed = await Auth.showConfirmModal({
          title: "Confirm Resolution",
          message: `Mark ${currentCmp.reference_id} as Resolved? The citizen will see this update on their dashboard.`,
          confirmText: "Mark Resolved",
          confirmClass: "btn-teal",
        });
        if (!confirmed) return;
      }

      const res = Store.assignAndUpdateComplaint(activeComplaintId, user, {
        assignedWorker,
        previousWorker: currentCmp ? currentCmp.assigned_worker : "",
        newStatus,
        note,
      });

      if (!res.ok) {
        showInlineAlert("modalManageError", res.error);
        return;
      }

      Auth.showToast(
        `${res.complaint.reference_id} updated to ${res.complaint.status}.`,
        "success"
      );
      openInspectModal(activeComplaintId);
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
