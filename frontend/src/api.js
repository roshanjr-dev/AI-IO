import axios from 'axios';

const API_BASE = '/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
});

// --- Graph ---
export const fetchGraph = () => api.get('/graph/');
export const fetchNodeDetails = (nodeId) => api.get(`/graph/node/${nodeId}`);

// --- Ingestion ---
export const uploadFile = (formData) => api.post('/ingest/upload', formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
export const fetchRecords = (sourceType) => {
  const params = sourceType ? { source_type: sourceType } : {};
  return api.get('/ingest/records', { params });
};
export const fetchIngestionStats = () => api.get('/ingest/stats');

// --- Entities ---
export const fetchEntities = (type, search) => {
  const params = {};
  if (type) params.type = type;
  if (search) params.search = search;
  return api.get('/entities/', { params });
};
export const fetchEntity = (id) => api.get(`/entities/${id}`);
export const fetchEntityTypes = () => api.get('/entities/types');
export const fetchUniqueEntities = (type) => {
  const params = type ? { type } : {};
  return api.get('/entities/unique', { params });
};

// --- Alias ---
export const fetchPendingAliases = () => api.get('/alias/pending');
export const fetchAllAliases = () => api.get('/alias/all');
export const confirmAlias = (id) => api.post(`/alias/${id}/confirm`);
export const rejectAlias = (id) => api.post(`/alias/${id}/reject`);
export const evaluateAliases = () => api.post('/alias/evaluate');

// --- Evidence ---
export const fetchNodeEvidence = (entityId) => api.get(`/evidence/node/${entityId}`);
export const fetchEdgeEvidence = (relId) => api.get(`/evidence/edge/${relId}`);
export const fetchBulkEdgeEvidence = (relIds) => api.post('/evidence/edges', { relationship_ids: relIds });

// --- Analytics ---
export const fetchBridges = () => api.get('/analytics/bridges');
export const fetchCrossCase = () => api.get('/analytics/cross-case');
export const fetchGaps = () => api.get('/analytics/gaps');
export const fetchFinancialAnomalies = () => api.get('/analytics/financial');
export const fetchSummary = () => api.get('/analytics/summary');

export default api;
