import { useState, useEffect } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, Loader2, Database, ListFilter, Shield, Building2, FileCheck, Layers } from 'lucide-react';
import { uploadFile, fetchRecords, fetchIngestionStats, fetchAgencies, fetchCaseLeaderboard } from '../api';

export default function UploadPanel({ currentAgency, onUploadComplete }) {
  const [file, setFile] = useState(null);
  const [sourceType, setSourceType] = useState('FIR');
  const [officerName, setOfficerName] = useState('');
  const [officialRecordNumber, setOfficialRecordNumber] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [forceUpdate, setForceUpdate] = useState(false);

  const [agencies, setAgencies] = useState([]);
  const [cases, setCases] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [duplicateModal, setDuplicateModal] = useState(null);
  const [error, setError] = useState(null);
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState(null);
  const [filterType, setFilterType] = useState('');

  useEffect(() => {
    loadMetaData();
    loadData();
  }, [filterType, currentAgency]);

  const loadMetaData = async () => {
    try {
      const [agRes, csRes] = await Promise.all([
        fetchAgencies(),
        fetchCaseLeaderboard(null, true),
      ]);
      setAgencies(agRes.data);
      setCases(csRes.data);
    } catch (err) {
      console.error("Failed to load metadata:", err);
    }
  };

  const loadData = async () => {
    try {
      const [recRes, statRes] = await Promise.all([
        fetchRecords(filterType),
        fetchIngestionStats(),
      ]);
      setRecords(recRes.data);
      setStats(statRes.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (selected) {
      const ext = selected.name.substring(selected.name.lastIndexOf('.')).toLowerCase();
      if (!['.txt', '.text', '.csv'].includes(ext)) {
        setError(`Unsupported file format "${ext}". Only text (.txt) and CSV (.csv) files are supported for ingestion.`);
        setFile(null);
        return;
      }
      setError(null);
      setFile(selected);
      
      const fname = selected.name.toLowerCase();
      if (fname.includes('cdr') || fname.includes('call')) setSourceType('CDR');
      else if (fname.includes('transaction') || fname.includes('bank')) setSourceType('TRANSACTION');
      else if (fname.includes('surveillance')) setSourceType('SURVEILLANCE');
      else setSourceType('FIR');
    }
  };

  const submitUpload = async (overrideForce = false) => {
    if (!file) return;

    setUploading(true);
    setError(null);
    setUploadResult(null);
    setDuplicateModal(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('source_type', sourceType);
    if (currentAgency) formData.append('agency_id', currentAgency.id);
    if (officerName) formData.append('uploading_officer', officerName);
    if (officialRecordNumber) formData.append('official_record_number', officialRecordNumber);
    if (selectedCaseId) formData.append('case_id', selectedCaseId);
    if (overrideForce || forceUpdate) formData.append('force_update', 'true');

    try {
      const res = await uploadFile(formData);
      setUploadResult(res.data.stats);
      setFile(null);
      setOfficialRecordNumber('');
      loadData();
      if (onUploadComplete) onUploadComplete();
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.duplicate_found) {
        setDuplicateModal(err.response.data);
      } else {
        setError(err.response?.data?.error || 'Upload failed');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = (e) => {
    e.preventDefault();
    submitUpload(false);
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Upload className="w-5 h-5 text-indigo-400" /> Provenance-Backed Ingestion Hub
          </h2>
          <p className="text-xs text-aiio-400 mt-1">
            Ingest official police records, FIR text, CDR CSVs, or transactions linked to station identity and case references.
          </p>
        </div>
        {stats && (
          <div className="flex gap-4 text-xs">
            <div className="glass-card px-3 py-2 text-center">
              <span className="text-aiio-400 block">Total Records</span>
              <span className="text-lg font-bold text-indigo-400">{stats.total_source_records}</span>
            </div>
            <div className="glass-card px-3 py-2 text-center">
              <span className="text-aiio-400 block">Extracted Entities</span>
              <span className="text-lg font-bold text-cyan-400">{stats.total_entities}</span>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Form */}
        <div className="glass-card p-6 lg:col-span-1 space-y-4">
          <h3 className="text-sm font-semibold text-white mb-2 flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-400" /> Ingest Official Record
          </h3>

          <form onSubmit={handleUploadSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">Source Type</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
                className="w-full bg-aiio-800 border border-aiio-600 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="FIR">FIR / Incident Text (.txt)</option>
                <option value="CDR">Call Detail Record (.csv)</option>
                <option value="TRANSACTION">Bank Transactions (.csv)</option>
                <option value="SURVEILLANCE">Surveillance Log (.txt)</option>
              </select>
            </div>

            {/* Official Record Number */}
            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">Official Reference Number</label>
              <input
                type="text"
                value={officialRecordNumber}
                onChange={(e) => setOfficialRecordNumber(e.target.value)}
                placeholder="e.g. OFF-REC-2024-999"
                className="w-full bg-aiio-800 border border-aiio-600 rounded-lg px-3 py-1.5 text-xs text-white font-mono placeholder:text-aiio-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Uploading Officer */}
            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">Uploading Officer Name</label>
              <input
                type="text"
                value={officerName}
                onChange={(e) => setOfficerName(e.target.value)}
                placeholder="e.g. Inspector R. Sharma"
                className="w-full bg-aiio-800 border border-aiio-600 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-aiio-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Link to Case */}
            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">Link to Case (FIR)</label>
              <select
                value={selectedCaseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                className="w-full bg-aiio-800 border border-aiio-600 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
              >
                <option value="">-- Select Existing Case --</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fir_number} ({c.station})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">File Upload (.txt, .csv)</label>
              <div className="border-2 border-dashed border-aiio-600 rounded-lg p-5 text-center hover:border-indigo-500 transition-colors cursor-pointer relative">
                <input
                  type="file"
                  onChange={handleFileChange}
                  accept=".txt,.text,.csv"
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <Upload className="w-6 h-6 text-aiio-400 mx-auto mb-1" />
                {file ? (
                  <p className="text-xs text-indigo-300 font-medium">{file.name}</p>
                ) : (
                  <p className="text-xs text-aiio-400">
                    Drag & drop or <span className="text-indigo-400 underline">browse</span> (.txt, .csv)
                  </p>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={!file || uploading}
              className={`w-full py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                !file || uploading
                  ? 'bg-aiio-700 text-aiio-500 cursor-not-allowed'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30'
              }`}
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Extracting Entities & Provenance...
                </>
              ) : (
                'Ingest & Parse File'
              )}
            </button>
          </form>

          {/* Duplicate Detection Alert Modal */}
          {duplicateModal && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" /> Duplicate Record Detected
              </div>
              <p className="text-aiio-300 text-[11px]">
                {duplicateModal.error}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => submitUpload(true)}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-medium rounded text-[11px]"
                >
                  Upload as Update
                </button>
                <button
                  onClick={() => setDuplicateModal(null)}
                  className="px-3 py-1.5 bg-aiio-800 hover:bg-aiio-700 text-aiio-300 font-medium rounded text-[11px]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Detailed Summary Output */}
          {uploadResult && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-emerald-400 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" /> Ingestion & Validation Summary
                </div>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  uploadResult.status === 'NEEDS_REVIEW' ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-300'
                }`}>
                  {uploadResult.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                <div className="bg-aiio-900/60 p-2 rounded border border-aiio-800">
                  <span className="text-aiio-400 block text-[10px]">Extracted Entities</span>
                  <span className="text-emerald-300 font-bold">{uploadResult.entities_extracted}</span>
                </div>
                <div className="bg-aiio-900/60 p-2 rounded border border-aiio-800">
                  <span className="text-aiio-400 block text-[10px]">Matched In Database</span>
                  <span className="text-cyan-300 font-bold">{uploadResult.matched_existing_entities}</span>
                </div>
              </div>

              {uploadResult.matched_entities_list && uploadResult.matched_entities_list.length > 0 && (
                <div className="pt-2">
                  <span className="text-[10px] text-aiio-400 font-semibold uppercase block mb-1">
                    Matched Pre-Existing System Entities ({uploadResult.matched_entities_list.length})
                  </span>
                  <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                    {uploadResult.matched_entities_list.map((m, idx) => (
                      <div key={idx} className="flex items-center justify-between p-1.5 bg-aiio-900/70 rounded text-[10px]">
                        <span className="font-bold text-white">{m.value}</span>
                        <span className="text-indigo-400 font-mono">{m.entity_type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}
        </div>

        {/* Source Records List with Provenance Badges */}
        <div className="glass-card p-6 lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-400" /> Provenance Records Store
            </h3>

            <div className="flex items-center gap-2">
              <ListFilter className="w-3.5 h-3.5 text-aiio-400" />
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="bg-aiio-800 border border-aiio-600 rounded-lg px-2.5 py-1 text-xs text-aiio-200 focus:outline-none"
              >
                <option value="">All Types</option>
                <option value="FIR">FIR</option>
                <option value="CDR">CDR</option>
                <option value="TRANSACTION">Transaction</option>
                <option value="SURVEILLANCE">Surveillance</option>
              </select>
            </div>
          </div>

          <div className="flex-1 space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {records.length === 0 ? (
              <p className="text-xs text-aiio-500 text-center py-8">No source records stored yet.</p>
            ) : (
              records.map((r) => (
                <div key={r.id} className="p-3 bg-aiio-800/60 rounded-lg border border-aiio-700/50 hover:border-indigo-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-indigo-500/20 text-indigo-300">
                        {r.source_type}
                      </span>
                      <span className="text-xs font-mono text-aiio-200">{r.source_file}</span>
                      {r.official_record_number && (
                        <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                          {r.official_record_number}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-aiio-500">ID #{r.id}</span>
                  </div>

                  <div className="flex items-center gap-3 text-[10px] text-aiio-400 pt-1">
                    <span className="flex items-center gap-1">
                      <Building2 className="w-3 h-3 text-aiio-500" />
                      {r.uploading_agency_name || 'System Default'}
                    </span>
                    {r.uploading_officer && (
                      <span>Officer: {r.uploading_officer}</span>
                    )}
                    {r.fir_number && (
                      <span className="font-mono text-indigo-300">Case: {r.fir_number}</span>
                    )}
                  </div>

                  <p className="text-xs text-aiio-400 font-mono line-clamp-2 bg-aiio-900/50 p-2 rounded mt-1 border border-aiio-800">
                    {r.raw_content}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

