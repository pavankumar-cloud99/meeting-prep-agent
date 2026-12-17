const API = import.meta.env.VITE_API_URL || ''

async function request(path, options = {}) {
  const response = await fetch(`${API}/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try { message = (await response.json()).detail || message } catch {}
    throw new Error(message)
  }
  return response.status === 204 ? null : response.json()
}

export const api = {
  meetings: () => request('/meetings'),
  createMeeting: (data) => request('/meetings', { method: 'POST', body: JSON.stringify(data) }),
  updateMeeting: (id, data) => request(`/meetings/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  removeMeeting: (id) => request(`/meetings/${id}`, { method: 'DELETE' }),
  tasks: () => request('/tasks'),
  createTask: (data) => request('/tasks', { method: 'POST', body: JSON.stringify(data) }),
  updateTask: (id, data) => request(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  removeTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),
  summarize: (data) => request('/ai/summarize', { method: 'POST', body: JSON.stringify(data) }),
  briefing: (data) => request('/ai/briefing', { method: 'POST', body: JSON.stringify(data) }),
  askMemory: (question) => request('/ai/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  searchMemory: (query) => request(`/memory/search?query=${encodeURIComponent(query)}`),
  memoryStatus: () => request('/memory/status'),
}
