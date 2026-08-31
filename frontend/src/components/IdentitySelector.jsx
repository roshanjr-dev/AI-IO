import { Building2, Globe, ShieldCheck } from 'lucide-react';

export default function IdentitySelector({ agencies, currentAgency, onAgencyChange, showAllAgencies, onToggleShowAll }) {
  return (
    <div className="flex flex-wrap items-center gap-3 bg-aiio-900/90 backdrop-blur border-b border-aiio-800 px-6 py-2.5 text-xs text-aiio-300">
      {/* Station Selector Dropdown */}
      <div className="flex items-center gap-2">
        <Building2 className="w-4 h-4 text-indigo-400" />
        <span className="font-semibold text-aiio-200">Active Station / Agency:</span>
        <select
          value={currentAgency ? currentAgency.id : ''}
          onChange={(e) => {
            const agId = parseInt(e.target.value, 10);
            const selected = agencies.find(a => a.id === agId);
            onAgencyChange(selected || null);
          }}
          className="bg-aiio-800 border border-aiio-700 text-white font-medium px-3 py-1 rounded-lg focus:outline-none focus:border-indigo-500 transition-colors"
        >
          {agencies.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.jurisdiction})
            </option>
          ))}
        </select>
      </div>

      {/* Scope Badge */}
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-[11px] font-medium">
        <ShieldCheck className="w-3.5 h-3.5" />
        <span>
          {showAllAgencies
            ? 'Cross-Agency Multi-Station Visibility Enabled'
            : `Scoped: ${currentAgency ? currentAgency.name : 'All'}`}
        </span>
      </div>

      {/* Cross-Agency Visibility Toggle */}
      <div className="ml-auto flex items-center gap-2">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <Globe className={`w-3.5 h-3.5 ${showAllAgencies ? 'text-amber-400' : 'text-aiio-500'}`} />
          <span className="text-aiio-300 font-medium">Include Cross-Agency Data</span>
          <input
            type="checkbox"
            checked={showAllAgencies}
            onChange={(e) => onToggleShowAll(e.target.checked)}
            className="w-4 h-4 rounded bg-aiio-800 border-aiio-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
}
