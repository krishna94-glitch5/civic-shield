const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export async function fetchMeta() {
  const res = await fetch(`${API_BASE}/api/health`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load wards and departments");
  return res.json();
}

export async function fetchComplaints(filters = {}) {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.ward_id) params.set("ward_id", filters.ward_id);
  if (filters.status) params.set("status", filters.status);

  const qs = params.toString();
  const res = await fetch(`${API_BASE}/api/complaints${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to load complaints");
  return res.json();
}

export async function submitComplaint(formData) {
  const res = await fetch(`${API_BASE}/api/complaints`, {
    method: "POST",
    body: formData,
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to submit complaint");
  return data;
}

export async function trackComplaint(code) {
  const res = await fetch(
    `${API_BASE}/api/complaints/track/${encodeURIComponent(code.trim())}`,
    {
      cache: "no-store",
      credentials: "include",
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Complaint not found");
  return data;
}

export async function upvoteComplaint(id) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}/upvote`, {
    method: "PATCH",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to upvote");
    err.status = res.status;
    err.userAction = data.user_action;
    throw err;
  }
  return data;
}

export async function flagComplaint(id) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}/flag`, {
    method: "PATCH",
    credentials: "include",
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to flag");
    err.status = res.status;
    err.userAction = data.user_action;
    throw err;
  }
  return data;
}

export async function fetchAdminComplaints(adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/admin/all`, {
    cache: "no-store",
    credentials: "include",
    headers: { "x-admin-key": adminKey },
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to load admin dashboard");
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function updateComplaintStatus(id, status, adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}/status`, {
    method: "PATCH",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "x-admin-key": adminKey,
    },
    body: JSON.stringify({ status }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to update status");
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function updateComplaintVisibility(id, isHidden, adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}/visibility`, {
    method: "PATCH",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "x-admin-key": adminKey,
    },
    body: JSON.stringify({ is_hidden: isHidden }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to update visibility");
    err.status = res.status;
    throw err;
  }
  return data;
}