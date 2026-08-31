import { X, FileText, Calendar, Hash, Tag } from 'lucide-react';

export default function EvidenceModal({ data, onClose }) {
  if (!data) return null;

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
      <div className="glass-card max-w-2xl w-full max-h-[85vh] flex flex-col border border-indigo-500/30 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-indigo-500/20 flex items-center justify-between bg-aiio-900/80">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="text-sm font-bold text-white">{data.source_file}</h3>
              <p className="text-[10px] text-aiio-400 uppercase font-mono">
                {data.source_type} · Record Index #{data.record_index}
              </p>
            </div>
          </div>

          <button onClick={onClose} className="p-1 hover:bg-aiio-700 rounded text-aiio-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5 text-aiio-300">
              <Hash className="w-3.5 h-3.5 text-indigo-400" />
              <span>Record ID: {data.id}</span>
            </div>
            {data.record_date && (
              <div className="flex items-center gap-1.5 text-aiio-300">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                <span>Date: {data.record_date}</span>
              </div>
            )}
          </div>

          <div>
            <span className="text-[10px] uppercase font-bold text-aiio-400 tracking-wider block mb-2">
              Raw Source Text Content (Line #{data.record_index})
            </span>
            <div className="bg-aiio-950 p-4 rounded-xl border border-aiio-800 font-mono text-xs text-aiio-200 leading-relaxed whitespace-pre-wrap selection:bg-indigo-500 selection:text-white">
              {data.raw_content}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-indigo-500/20 bg-aiio-900/80 flex items-center justify-between text-xs">
          <span className="text-aiio-400 italic text-[11px]">
            Strict Provenance Chain: This raw record directly anchors extracted entities/edges.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-aiio-700 hover:bg-aiio-600 text-white rounded-lg font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
