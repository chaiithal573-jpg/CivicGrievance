/**
 * CivicStore — Client-side prototype data layer backed by localStorage.
 * Mirrors the relational schema (users, complaints, complaint_updates, notifications)
 * so the frontend runs end-to-end immediately and can be swapped to Flask API endpoints.
 */
(function (global) {
  "use strict";

  const DB_KEY = "civic_shivamogga_db_v1";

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

  // Lightweight deterministic hash only for prototype localStorage simulation.
  // Production backend MUST use Werkzeug's generate_password_hash / check_password_hash.
  function protoHash(password) {
    let hash = 5381;
    for (let i = 0; i < password.length; i += 1) {
      hash = (hash * 33) ^ password.charCodeAt(i);
    }
    return "proto_" + (hash >>> 0).toString(16);
  }

  function nowIso(offsetMinutes = 0) {
    return new Date(Date.now() + offsetMinutes * 60000).toISOString();
  }

  function createSeedDatabase() {
    const citizen1Id = "usr_cit_1";
    const citizen2Id = "usr_cit_2";
    const authorityId = "usr_auth_1";

    const users = [
      {
        id: citizen1Id,
        full_name: "Ananya Rao",
        phone: "9845012345",
        email: "ananya.rao@example.com",
        street_address: "14, 2nd Cross, Gopalagowda Extension",
        city: "Shivamogga",
        pin_code: "577205",
        password_hash: protoHash("Citizen@123"),
        role: "citizen",
        created_at: nowIso(-4320),
      },
      {
        id: citizen2Id,
        full_name: "Raghavendra Kulkarni",
        phone: "9900112233",
        email: "raghav@example.com",
        street_address: "28, 100 Feet Road, Vinoba Nagar",
        city: "Shivamogga",
        pin_code: "577204",
        password_hash: protoHash("Citizen@123"),
        role: "citizen",
        created_at: nowIso(-3600),
      },
      {
        id: authorityId,
        full_name: "Ramesh Gowda (Municipal Nodal Officer)",
        phone: "9448001100",
        email: "officer@shivamogga.civic",
        street_address: "Shivamogga City Corporation, B.H. Road",
        city: "Shivamogga",
        pin_code: "577201",
        password_hash: protoHash("Authority@123"),
        role: "authority",
        created_at: nowIso(-10080),
      },
    ];

    const complaints = [
      {
        id: "cmp_1",
        reference_id: "SMG-2026-0001",
        user_id: citizen1Id,
        category: "Road/Pothole",
        title: "Deep pothole near Gopalagowda Main Circle",
        description:
          "A wide pothole has formed right after the bus stop turn, causing two-wheelers to swerve into oncoming traffic during evening peak hours.",
        local_office: "Shivamogga City Corp — Gopalagowda Extension",
        image_data: "",
        image_name: "",
        address: "Near Gopalagowda Main Circle, 100ft Road, Shivamogga",
        latitude: 13.9372,
        longitude: 75.5528,
        status: "In Progress",
        assigned_worker: "Roads & Civil Maintenance Squad A",
        created_at: nowIso(-2880),
        updated_at: nowIso(-640),
      },
      {
        id: "cmp_2",
        reference_id: "SMG-2026-0002",
        user_id: citizen1Id,
        category: "Streetlight",
        title: "Three consecutive LED streetlights non-functional",
        description:
          "The stretch between 3rd Cross and the park gate has been completely dark for four nights, creating safety concerns for pedestrians.",
        local_office: "Shivamogga City Corp — Gopalagowda Extension",
        image_data: "",
        image_name: "",
        address: "3rd Cross Park Lane, Gopalagowda Extension, Shivamogga",
        latitude: 13.9348,
        longitude: 75.5561,
        status: "Pending",
        assigned_worker: "",
        created_at: nowIso(-420),
        updated_at: nowIso(-420),
      },
      {
        id: "cmp_3",
        reference_id: "SMG-2026-0003",
        user_id: citizen1Id,
        category: "Garbage/Waste",
        title: "Overflowing community waste bin at Gandhi Bazaar corner",
        description:
          "Waste has not been cleared for two days near the vegetable market entrance and stray animals are scattering refuse on the footpath.",
        local_office: "Shivamogga City Corp — Gandhi Bazaar",
        image_data: "",
        image_name: "",
        address: "Gandhi Bazaar East Entrance, Shivamogga (Manual entry)",
        latitude: null,
        longitude: null,
        status: "Resolved",
        assigned_worker: "Solid Waste Management Crew",
        created_at: nowIso(-5760),
        updated_at: nowIso(-1440),
      },
      {
        id: "cmp_4",
        reference_id: "SMG-2026-0004",
        user_id: citizen2Id,
        category: "Water Supply/Leakage",
        title: "Drinking water main valve leakage on Vinoba Nagar 2nd Stage",
        description:
          "Continuous clean water leakage from the junction valve box since morning, flooding the roadside drain.",
        local_office: "Shivamogga City Corp — Vinoba Nagar",
        image_data: "",
        image_name: "",
        address: "Vinoba Nagar 2nd Stage, Near Water Tank, Shivamogga",
        latitude: 13.9445,
        longitude: 75.5658,
        status: "Assigned",
        assigned_worker: "Water Supply & Pipeline Engineers",
        created_at: nowIso(-960),
        updated_at: nowIso(-300),
      },
    ];

    const complaint_updates = [
      {
        id: "upd_1",
        complaint_id: "cmp_1",
        updated_by: "Ananya Rao (Citizen)",
        old_status: "",
        new_status: "Pending",
        note: "Complaint submitted by citizen.",
        created_at: nowIso(-2880),
      },
      {
        id: "upd_2",
        complaint_id: "cmp_1",
        updated_by: "Ramesh Gowda (Municipal Nodal Officer)",
        old_status: "Pending",
        new_status: "Assigned",
        note: "Assigned to Roads & Civil Maintenance Squad A for site inspection.",
        created_at: nowIso(-1900),
      },
      {
        id: "upd_3",
        complaint_id: "cmp_1",
        updated_by: "Ramesh Gowda (Municipal Nodal Officer)",
        old_status: "Assigned",
        new_status: "In Progress",
        note: "Barricades placed; cold-mix asphalt patching scheduled for completion within 24 hours.",
        created_at: nowIso(-640),
      },
      {
        id: "upd_4",
        complaint_id: "cmp_2",
        updated_by: "Ananya Rao (Citizen)",
        old_status: "",
        new_status: "Pending",
        note: "Complaint submitted by citizen.",
        created_at: nowIso(-420),
      },
      {
        id: "upd_5",
        complaint_id: "cmp_3",
        updated_by: "Ananya Rao (Citizen)",
        old_status: "",
        new_status: "Pending",
        note: "Complaint submitted by citizen.",
        created_at: nowIso(-5760),
      },
      {
        id: "upd_6",
        complaint_id: "cmp_3",
        updated_by: "Ramesh Gowda (Municipal Nodal Officer)",
        old_status: "Pending",
        new_status: "Assigned",
        note: "Dispatched morning collection tipper and sanitation team.",
        created_at: nowIso(-4200),
      },
      {
        id: "upd_7",
        complaint_id: "cmp_3",
        updated_by: "Ramesh Gowda (Municipal Nodal Officer)",
        old_status: "Assigned",
        new_status: "Resolved",
        note: "Area cleared and sanitized; secondary bin placed.",
        created_at: nowIso(-1440),
      },
      {
        id: "upd_8",
        complaint_id: "cmp_4",
        updated_by: "Raghavendra Kulkarni (Citizen)",
        old_status: "",
        new_status: "Pending",
        note: "Complaint submitted by citizen.",
        created_at: nowIso(-960),
      },
      {
        id: "upd_9",
        complaint_id: "cmp_4",
        updated_by: "Ramesh Gowda (Municipal Nodal Officer)",
        old_status: "Pending",
        new_status: "Assigned",
        note: "Assigned to Water Supply & Pipeline Engineers for gasket replacement.",
        created_at: nowIso(-300),
      },
    ];

    const notifications = [
      {
        id: "ntf_1",
        user_id: citizen1Id,
        complaint_id: "cmp_1",
        reference_id: "SMG-2026-0001",
        message: "Your complaint SMG-2026-0001 moved to In Progress: Cold-mix patching scheduled.",
        read: false,
        created_at: nowIso(-640),
      },
      {
        id: "ntf_2",
        user_id: citizen1Id,
        complaint_id: "cmp_3",
        reference_id: "SMG-2026-0003",
        message: "Your complaint SMG-2026-0003 was marked Resolved by Municipal Nodal Officer.",
        read: true,
        created_at: nowIso(-1440),
      },
    ];

    return {
      users,
      complaints,
      complaint_updates,
      notifications,
      sequence: 5,
    };
  }

  function loadDb() {
    try {
      const raw = global.localStorage.getItem(DB_KEY);
      if (!raw) {
        const seeded = createSeedDatabase();
        saveDb(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.complaints)) {
        const seeded = createSeedDatabase();
        saveDb(seeded);
        return seeded;
      }
      return parsed;
    } catch (_err) {
      const seeded = createSeedDatabase();
      saveDb(seeded);
      return seeded;
    }
  }

  function saveDb(db) {
    global.localStorage.setItem(DB_KEY, JSON.stringify(db));
  }

  function sanitizeUser(user) {
    if (!user) return null;
    const copy = Object.assign({}, user);
    delete copy.password_hash;
    return copy;
  }

  function registerCitizen(payload) {
    const db = loadDb();
    const email = (payload.email || "").trim().toLowerCase();
    const phone = (payload.phone || "").trim();

    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return { ok: false, error: "An account with this email address already exists." };
    }
    if (db.users.some((u) => u.phone === phone)) {
      return { ok: false, error: "An account with this phone number already exists." };
    }

    const newUser = {
      id: "usr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      full_name: payload.full_name.trim(),
      phone,
      email,
      street_address: payload.street_address.trim(),
      city: payload.city.trim(),
      pin_code: payload.pin_code.trim(),
      password_hash: protoHash(payload.password),
      role: "citizen", // Hard-locked to citizen; authority accounts cannot self-register
      created_at: nowIso(),
    };

    db.users.push(newUser);
    saveDb(db);
    return { ok: true, user: sanitizeUser(newUser) };
  }

  function authenticate(identifier, password, expectedRole) {
    const db = loadDb();
    const cleanId = (identifier || "").trim().toLowerCase();
    const passHash = protoHash(password || "");

    const user = db.users.find(
      (u) => u.email.toLowerCase() === cleanId || u.phone === cleanId
    );

    if (!user || user.password_hash !== passHash) {
      return { ok: false, error: "Invalid email/phone or password." };
    }

    if (expectedRole && user.role !== expectedRole) {
      if (expectedRole === "authority") {
        return {
          ok: false,
          error: "Access denied. This portal is restricted to authorised municipal staff only.",
        };
      }
      return {
        ok: false,
        error: "Authority accounts must sign in through the Authority Login portal.",
      };
    }

    return { ok: true, user: sanitizeUser(user) };
  }

  function getUserById(userId) {
    const db = loadDb();
    const found = db.users.find((u) => u.id === userId);
    return sanitizeUser(found);
  }

  function getComplaintsForCitizen(userId) {
    const db = loadDb();
    return db.complaints
      .filter((c) => c.user_id === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  function getAllComplaints() {
    const db = loadDb();
    return db.complaints
      .map((c) => {
        const owner = db.users.find((u) => u.id === c.user_id);
        return Object.assign({}, c, {
          citizen_name: owner ? owner.full_name : "Unknown Citizen",
          citizen_phone: owner ? owner.phone : "",
          citizen_email: owner ? owner.email : "",
        });
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  function getComplaintById(idOrRef) {
    const db = loadDb();
    const c = db.complaints.find(
      (item) => item.id === idOrRef || item.reference_id === idOrRef
    );
    if (!c) return null;
    const owner = db.users.find((u) => u.id === c.user_id);
    const updates = db.complaint_updates
      .filter((u) => u.complaint_id === c.id)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

    return Object.assign({}, c, {
      citizen_name: owner ? owner.full_name : "Unknown Citizen",
      citizen_phone: owner ? owner.phone : "",
      citizen_email: owner ? owner.email : "",
      updates,
    });
  }

  function createComplaint(userId, payload) {
    const db = loadDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user || user.role !== "citizen") {
      return { ok: false, error: "Only signed-in citizens can submit complaints." };
    }

    const seq = db.sequence || db.complaints.length + 1;
    const refId = "SMG-2026-" + String(seq).padStart(4, "0");
    const cmpId = "cmp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);
    const timestamp = nowIso();

    const complaint = {
      id: cmpId,
      reference_id: refId,
      user_id: userId,
      category: payload.category,
      title: payload.title.trim(),
      description: payload.description.trim(),
      local_office: payload.local_office || LOCAL_OFFICES[0],
      image_data: payload.image_data || "",
      image_name: payload.image_name || "",
      address: payload.address.trim(),
      latitude: typeof payload.latitude === "number" ? payload.latitude : null,
      longitude: typeof payload.longitude === "number" ? payload.longitude : null,
      status: "Pending",
      assigned_worker: "",
      created_at: timestamp,
      updated_at: timestamp,
    };

    db.complaints.push(complaint);
    db.sequence = seq + 1;

    db.complaint_updates.push({
      id: "upd_" + Date.now(),
      complaint_id: cmpId,
      updated_by: user.full_name + " (Citizen)",
      old_status: "",
      new_status: "Pending",
      note: "Complaint submitted and registered with reference ID " + refId + ".",
      created_at: timestamp,
    });

    saveDb(db);
    return { ok: true, complaint };
  }

  function assignAndUpdateComplaint(complaintId, authorityUser, changes) {
    if (!authorityUser || authorityUser.role !== "authority") {
      return { ok: false, error: "Forbidden: Authority privileges required." };
    }

    const db = loadDb();
    const idx = db.complaints.findIndex((c) => c.id === complaintId);
    if (idx === -1) {
      return { ok: false, error: "Complaint record not found." };
    }

    const existing = db.complaints[idx];
    const oldStatus = existing.status;
    const newStatus = changes.newStatus || oldStatus;
    const worker = (changes.assignedWorker || "").trim();
    const note = (changes.note || "").trim();
    const timestamp = nowIso();

    if (!STATUSES.includes(newStatus)) {
      return { ok: false, error: "Invalid status value." };
    }

    existing.assigned_worker = worker;
    existing.status = newStatus;
    existing.updated_at = timestamp;
    db.complaints[idx] = existing;

    const summaryParts = [];
    if (worker && worker !== (changes.previousWorker || "")) {
      summaryParts.push("Assigned to " + worker + ".");
    }
    if (note) {
      summaryParts.push(note);
    } else if (oldStatus !== newStatus) {
      summaryParts.push("Status updated from " + oldStatus + " to " + newStatus + ".");
    }

    db.complaint_updates.push({
      id: "upd_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      complaint_id: existing.id,
      updated_by: authorityUser.full_name,
      old_status: oldStatus,
      new_status: newStatus,
      note: summaryParts.join(" ") || "Record reviewed by authority.",
      created_at: timestamp,
    });

    // Notify citizen in-app whenever status changes or worker is assigned
    db.notifications.unshift({
      id: "ntf_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
      user_id: existing.user_id,
      complaint_id: existing.id,
      reference_id: existing.reference_id,
      message:
        existing.reference_id +
        " is now " +
        newStatus +
        (worker ? " (Assigned: " + worker + ")" : "") +
        (note ? " — " + note : ""),
      read: false,
      created_at: timestamp,
    });

    saveDb(db);
    return { ok: true, complaint: getComplaintById(existing.id) };
  }

  function getNotificationsForUser(userId) {
    const db = loadDb();
    return db.notifications
      .filter((n) => n.user_id === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  function markNotificationRead(notifId) {
    const db = loadDb();
    const item = db.notifications.find((n) => n.id === notifId);
    if (item) {
      item.read = true;
      saveDb(db);
    }
  }

  function markAllNotificationsRead(userId) {
    const db = loadDb();
    db.notifications.forEach((n) => {
      if (n.user_id === userId) n.read = true;
    });
    saveDb(db);
  }

  function resetDemoData() {
    const seeded = createSeedDatabase();
    saveDb(seeded);
    return seeded;
  }

  global.CivicStore = {
    CATEGORIES,
    STATUSES,
    LOCAL_OFFICES,
    MUNICIPAL_TEAMS,
    SHIVAMOGGA_CENTER,
    registerCitizen,
    authenticate,
    getUserById,
    getComplaintsForCitizen,
    getAllComplaints,
    getComplaintById,
    createComplaint,
    assignAndUpdateComplaint,
    getNotificationsForUser,
    markNotificationRead,
    markAllNotificationsRead,
    resetDemoData,
  };
})(window);
