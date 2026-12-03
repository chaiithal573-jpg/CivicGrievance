/**
 * CivicUI & Auth Session Helpers
 * Handles role-based route protection (prototype client guard),
 * unified navigation bar, toast notifications, confirmation modals, and profile view.
 */
(function (global) {
  "use strict";

  const SESSION_KEY = "civic_shivamogga_session_v1";

  function getSession() {
    try {
      const raw = global.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.userId) return null;
      return global.CivicStore.getUserById(parsed.userId);
    } catch (_err) {
      return null;
    }
  }

  function setSession(user) {
    global.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ userId: user.id, role: user.role, loginAt: new Date().toISOString() })
    );
  }

  function clearSession() {
    global.localStorage.removeItem(SESSION_KEY);
  }

  function requireRole(expectedRole) {
    const user = getSession();
    if (!user) {
      const target =
        expectedRole === "authority" ? "authority-login.html" : "citizen-login.html";
      global.location.replace(target + "?notice=auth_required");
      return null;
    }
    if (expectedRole && user.role !== expectedRole) {
      const target =
        user.role === "authority" ? "authority-dashboard.html" : "citizen-dashboard.html";
      global.location.replace(target + "?notice=role_restricted");
      return null;
    }
    return user;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return "—";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function statusClass(status) {
    switch ((status || "").toLowerCase()) {
      case "pending":
        return "pending";
      case "assigned":
        return "assigned";
      case "in progress":
        return "in-progress";
      case "resolved":
        return "resolved";
      default:
        return "pending";
    }
  }

  function showToast(message, type = "info") {
    let container = document.getElementById("toastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "toastContainer";
      container.className = "toast-container";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = "toast " + type;
    toast.innerHTML =
      "<span>" +
      escapeHtml(message) +
      '</span><button type="button" aria-label="Dismiss notification" style="background:none;border:none;color:#cbd5e1;cursor:pointer;font-size:1.1rem;line-height:1;">&times;</button>';

    const closeBtn = toast.querySelector("button");
    closeBtn.addEventListener("click", () => toast.remove());
    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 5200);
  }

  function showConfirmModal({ title, message, confirmText = "Confirm", confirmClass = "btn-primary" }) {
    return new Promise((resolve) => {
      let backdrop = document.getElementById("civicConfirmModal");
      if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.id = "civicConfirmModal";
        backdrop.className = "modal-backdrop";
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");
        backdrop.innerHTML = `
          <div class="modal-dialog">
            <div class="modal-header">
              <h3 id="confirmModalTitle">Confirm Action</h3>
              <button type="button" class="modal-close" id="confirmModalX" aria-label="Close">&times;</button>
            </div>
            <div class="modal-body">
              <p id="confirmModalBody" style="margin:0;color:var(--text-secondary);"></p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" id="confirmModalCancel">Cancel</button>
              <button type="button" class="btn btn-primary" id="confirmModalOk">Confirm</button>
            </div>
          </div>`;
        document.body.appendChild(backdrop);
      }

      const titleEl = backdrop.querySelector("#confirmModalTitle");
      const bodyEl = backdrop.querySelector("#confirmModalBody");
      const okBtn = backdrop.querySelector("#confirmModalOk");
      const cancelBtn = backdrop.querySelector("#confirmModalCancel");
      const xBtn = backdrop.querySelector("#confirmModalX");

      titleEl.textContent = title || "Confirm Action";
      bodyEl.textContent = message || "Are you sure you want to proceed?";
      okBtn.textContent = confirmText;
      okBtn.className = "btn " + confirmClass;

      function cleanup(result) {
        backdrop.classList.remove("open");
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        xBtn.onclick = null;
        backdrop.onclick = null;
        resolve(result);
      }

      okBtn.onclick = () => cleanup(true);
      cancelBtn.onclick = () => cleanup(false);
      xBtn.onclick = () => cleanup(false);
      backdrop.onclick = (e) => {
        if (e.target === backdrop) cleanup(false);
      };

      backdrop.classList.add("open");
      okBtn.focus();
    });
  }

  function openProfileModal(user) {
    let backdrop = document.getElementById("civicProfileModal");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "civicProfileModal";
      backdrop.className = "modal-backdrop";
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");
      document.body.appendChild(backdrop);
    }

    backdrop.innerHTML = `
      <div class="modal-dialog">
        <div class="modal-header">
          <h3>Account Profile</h3>
          <button type="button" class="modal-close" id="profileCloseX" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <div style="display:grid;gap:0.75rem;font-size:0.92rem;">
            <div><span class="text-muted">Full Name:</span><br><strong>${escapeHtml(user.full_name)}</strong></div>
            <div><span class="text-muted">Role:</span><br><span class="role-pill ${user.role}">${escapeHtml(user.role)}</span></div>
            <div><span class="text-muted">Email:</span><br><strong>${escapeHtml(user.email)}</strong></div>
            <div><span class="text-muted">Phone:</span><br><strong>${escapeHtml(user.phone)}</strong></div>
            <div><span class="text-muted">Address:</span><br><strong>${escapeHtml(user.street_address)}, ${escapeHtml(user.city)} - ${escapeHtml(user.pin_code)}</strong></div>
            <div><span class="text-muted">Account Created:</span><br><span>${escapeHtml(formatDateTime(user.created_at))}</span></div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="profileCloseBtn">Close</button>
        </div>
      </div>`;

    const close = () => backdrop.classList.remove("open");
    backdrop.querySelector("#profileCloseX").onclick = close;
    backdrop.querySelector("#profileCloseBtn").onclick = close;
    backdrop.onclick = (e) => {
      if (e.target === backdrop) close();
    };
    backdrop.classList.add("open");
  }

  function renderHeader(activePage) {
    const user = getSession();
    const headerHost = document.getElementById("siteHeader");
    if (!headerHost) return;

    let navLinksHtml = "";
    if (!user) {
      navLinksHtml = `
        <a href="index.html" class="nav-link ${activePage === "home" ? "active" : ""}">Home</a>
        <a href="citizen-login.html" class="nav-link ${activePage === "citizen-login" ? "active" : ""}">Citizen Login</a>
        <a href="citizen-register.html" class="nav-link ${activePage === "citizen-register" ? "active" : ""}">Citizen Register</a>
        <a href="authority-login.html" class="nav-link ${activePage === "authority-login" ? "active" : ""}">Authority Login</a>
      `;
    } else if (user.role === "citizen") {
      navLinksHtml = `
        <a href="citizen-dashboard.html" class="nav-link ${activePage === "citizen-dashboard" ? "active" : ""}">Dashboard</a>
        <a href="submit-complaint.html" class="nav-link ${activePage === "submit-complaint" ? "active" : ""}">Report Issue</a>
        <button type="button" class="nav-link" id="navProfileBtn">Profile</button>
        <span class="nav-user-pill">
          <span>${escapeHtml(user.full_name.split(" ")[0])}</span>
          <span class="nav-role-tag">Citizen</span>
        </span>
        <button type="button" class="nav-link" id="navLogoutBtn">Logout</button>
      `;
    } else {
      navLinksHtml = `
        <a href="authority-dashboard.html" class="nav-link ${activePage === "authority-dashboard" ? "active" : ""}">Authority Console</a>
        <button type="button" class="nav-link" id="navProfileBtn">Profile</button>
        <span class="nav-user-pill">
          <span>${escapeHtml(user.full_name.split(" ")[0])}</span>
          <span class="nav-role-tag">Staff</span>
        </span>
        <button type="button" class="nav-link" id="navLogoutBtn">Logout</button>
      `;
    }

    const homeHref = !user
      ? "index.html"
      : user.role === "authority"
      ? "authority-dashboard.html"
      : "citizen-dashboard.html";

    headerHost.innerHTML = `
      <div class="prototype-strip">
        <div class="container">
          <span><strong>Shivamogga, Karnataka</strong> • Public Grievance &amp; Civic Issue Reporting System</span>
          <span>Academic Working Prototype (Local Browser Store — Ready for Flask + SQLite Backend)</span>
        </div>
      </div>
      <header class="site-header">
        <div class="container header-inner">
          <a href="${homeHref}" class="brand-link">
            <div class="brand-emblem" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 21h18"/>
                <path d="M5 21V7l7-4 7 4v14"/>
                <path d="M9 21v-6h6v6"/>
              </svg>
            </div>
            <div class="brand-text">
              <span class="brand-title">CivicPulse Shivamogga</span>
              <span class="brand-subtitle">Public Grievance &amp; Civic Issue Portal</span>
            </div>
          </a>

          <button type="button" class="nav-toggle" id="navMenuToggle" aria-expanded="false" aria-controls="mainNavLinks">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
            Menu
          </button>

          <nav class="header-nav" id="mainNavLinks" aria-label="Primary Navigation">
            ${navLinksHtml}
          </nav>
        </div>
      </header>
    `;

    const toggleBtn = document.getElementById("navMenuToggle");
    const navEl = document.getElementById("mainNavLinks");
    if (toggleBtn && navEl) {
      toggleBtn.addEventListener("click", () => {
        const isOpen = navEl.classList.toggle("open");
        toggleBtn.setAttribute("aria-expanded", String(isOpen));
      });
    }

    const profileBtn = document.getElementById("navProfileBtn");
    if (profileBtn && user) {
      profileBtn.addEventListener("click", () => openProfileModal(user));
    }

    const logoutBtn = document.getElementById("navLogoutBtn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        const confirmed = await showConfirmModal({
          title: "Sign Out",
          message: "Are you sure you want to log out of your current session?",
          confirmText: "Log Out",
          confirmClass: "btn-primary",
        });
        if (!confirmed) return;
        clearSession();
        global.location.href = "index.html?notice=logged_out";
      });
    }
  }

  function renderFooter() {
    const footerHost = document.getElementById("siteFooter");
    if (!footerHost) return;
    footerHost.innerHTML = `
      <footer class="site-footer">
        <div class="container footer-inner">
          <span>CivicPulse Shivamogga — Academic Prototype for Local Civic Issue Tracking (Karnataka, India)</span>
          <span>Notice: Prototype data is stored locally in your browser until connected to the Flask + SQLite backend.</span>
        </div>
      </footer>
    `;
  }

  function getQueryParam(key) {
    return new URLSearchParams(global.location.search).get(key);
  }

  global.CivicAuth = {
    getSession,
    setSession,
    clearSession,
    requireRole,
    renderHeader,
    renderFooter,
    showToast,
    showConfirmModal,
    escapeHtml,
    formatDateTime,
    statusClass,
    getQueryParam,
  };
})(window);
