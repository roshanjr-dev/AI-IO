import { useState, useEffect } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, Loader2, Database, ListFilter } from 'lucide-react';
import { uploadFile, fetchRecords, fetchIngestionStats } from '../api';

export default function UploadPanel({ onUploadComplete }) {
  const [file, setFile] = useState(null);
  const [sourceType, setSourceType] = useState('FIR');
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [error, setError] = useState(null);
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState(null);
  const [filterType, setFilterType] = useState('');

  useEffect(() => {
    loadData();
  }, [filterType]);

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
      setFile(selected);
      // Auto-detect type
      const fname = selected.name.toLowerCase();
      if (fname.includes('cdr') || fname.includes('call')) setSourceType('CDR');
      else if (fname.includes('transaction') || fname.includes('bank')) setSourceType('TRANSACTION');
      else if (fname.includes('surveillance')) setSourceType('SURVEILLANCE');
      else setSourceType('FIR');
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    setError(null);
    setUploadResult(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('source_type', sourceType);

    try {
      const res = await uploadFile(formData);
      setUploadResult(res.data.stats);
      setFile(null);
      loadData();
      if (onUploadComplete) onUploadComplete();
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Upload className="w-5 h-5 text-indigo-400" /> Data Ingestion Hub
          </h2>
          <p className="text-xs text-aiio-400 mt-1">
            Upload FIR text files, CDR CSVs, or bank transactions to populate the system of record.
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
        <div className="glass-card p-6 lg:col-span-1">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-400" /> Ingest New Case File
          </h3>

          <form onSubmit={handleUpload} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">Source Type</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
                className="w-full bg-aiio-800 border border-aiio-600 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="FIR">FIR / Incident Text (.txt)</option>
                <option value="CDR">Call Detail Record (.csv)</option>
                <option value="TRANSACTION">Bank Transactions (.csv)</option>
                <option value="SURVEILLANCE">Surveillance Log (.txt)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-aiio-300 mb-1">File</label>
              <div className="border-2 border-dashed border-aiio-600 rounded-lg p-6 text-center hover:border-indigo-500 transition-colors cursor-pointer relative">
                <input
                  type="file"
                  onChange={handleFileChange}
                  accept=".txt,.csv"
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <Upload className="w-8 h-8 text-aiio-400 mx-auto mb-2" />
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
                  <Loader2 className="w-4 h-4 animate-spin" /> Processing & Extracting...
                </>
              ) : (
                'Upload & Extract Entities'
              )}
            </button>
          </form>

          {/* Upload Status Alert */}
          {uploadResult && (
            <div className="mt-4 p-3 bg-green-500/10 border border-green-500/30 rounded-lg text-xs">
              <div className="flex items-center gap-1.5 text-green-400 font-medium mb-1">
                <CheckCircle2 className="w-4 h-4" /> File Processed Successfully
              </div>
              <p className="text-aiio-300 text-[11px]">
                Created {uploadResult.source_records_created} source records, extracted {uploadResult.entities_extracted} entities and {uploadResult.relationships_created} relationships.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}
        </div>

        {/* Source Records List */}
        <div className="glass-card p-6 lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-400" /> Source Records System of Record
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

          <div className="flex-1 space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {records.length === 0 ? (
              <p className="text-xs text-aiio-500 text-center py-8">No source records stored yet.</p>
            ) : (
              records.map((r) => (
                <div key={r.id} className="p-3 bg-aiio-800/60 rounded-lg border border-aiio-700/50 hover:border-indigo-500/30">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-indigo-500/20 text-indigo-300">
                        {r.source_type}
                      </span>
                      <span className="text-xs font-mono text-aiio-200">{r.source_file}</span>
                      <span className="text-[10px] text-aiio-500">Line #{r.record_index}</span>
                    </div>
                    <span className="text-[10px] font-mono text-aiio-500">ID #{r.id}</span>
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
