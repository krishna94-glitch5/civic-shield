import { supabase } from "@/lib/supabase";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

async function getAuthHeaders() {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchMeta() {
  const res = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load wards and departments");
  return res.json();
}

export async function fetchComplaints(filters = {}) {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.ward_id) params.set("ward_id", filters.ward_id);
  if (filters.status) params.set("status", filters.status);

  const qs = params.toString();
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/api/complaints${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
    headers,
  });
  if (!res.ok) throw new Error("Failed to load complaints");
  return res.json();
}

export async function submitComplaint(formData) {
  const res = await fetch(`${API_BASE}/api/complaints`, {
    method: "POST",
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to submit complaint");
  return data;
}

export async function trackComplaint(code) {
  const res = await fetch(
    `${API_BASE}/api/complaints/track/${encodeURIComponent(code.trim())}`,
    { cache: "no-store" }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Complaint not found");
  return data;
}

export async function upvoteComplaint(id) {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/api/complaints/${id}/upvote`, {
    method: "PATCH",
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to upvote");
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function flagComplaint(id) {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/api/complaints/${id}/flag`, {
    method: "PATCH",
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to flag");
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function fetchReviews(id) {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/api/complaints/${id}/reviews`, {
    cache: "no-store",
    headers,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load reviews");
  return data;
}

export async function submitReview(id, payload) {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/api/complaints/${id}/reviews`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to submit review");
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function fetchAdminComplaints(adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/admin/all`, {
    cache: "no-store",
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

export async function deleteComplaint(id, adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}`, {
    method: "DELETE",
    headers: { "x-admin-key": adminKey },
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to delete complaint");
    err.status = res.status;
    throw err;
  }
  return data;
}
export async function blockReporter(id, reason, adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}/block-reporter`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-admin-key": adminKey,
    },
    body: JSON.stringify({ reason }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to block reporter");
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function unblockReporter(id, adminKey) {
  const res = await fetch(`${API_BASE}/api/complaints/${id}/block-reporter`, {
    method: "DELETE",
    headers: { "x-admin-key": adminKey },
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || "Failed to unblock reporter");
    err.status = res.status;
    throw err;
  }
  return data;
}