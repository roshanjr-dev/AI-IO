import { useState, useEffect } from 'react';
import { Shield, Network, Upload, Users, AlertTriangle, Search, BarChart3, FileText, Building2 } from 'lucide-react';
import GraphView from './components/GraphView';
import Sidebar from './components/Sidebar';
import UploadPanel from './components/UploadPanel';
import AliasPanel from './components/AliasPanel';
import IntelPanel from './components/IntelPanel';
import CaseLeaderboard from './components/CaseLeaderboard';
import IdentitySelector from './components/IdentitySelector';
import EvidenceModal from './components/EvidenceModal';
import { fetchSummary, fetchAgencies } from './api';

const TABS = [
  { id: 'cases', label: 'Case Triage', icon: BarChart3 },
  { id: 'graph', label: 'Network Graph', icon: Network },
  { id: 'upload', label: 'Data Ingestion', icon: Upload },
  { id: 'alias', label: 'Alias Resolution', icon: Users },
  { id: 'intel', label: 'Intelligence', icon: AlertTriangle },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('cases');
  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [selectedCaseForGraph, setSelectedCaseForGraph] = useState(null);
  const [evidenceModal, setEvidenceModal] = useState(null);

  const [agencies, setAgencies] = useState([]);
  const [currentAgency, setCurrentAgency] = useState(null);
  const [showAllAgencies, setShowAllAgencies] = useState(false);

  const [summary, setSummary] = useState(null);
  const [graphKey, setGraphKey] = useState(0);

  useEffect(() => {
    fetchAgencies()
      .then((r) => {
        setAgencies(r.data);
        if (r.data.length > 0 && !currentAgency) {
          setCurrentAgency(r.data[0]);
        }
      })
      .catch((err) => console.error("Failed to fetch agencies:", err));
  }, []);

  useEffect(() => {
    const agId = currentAgency ? currentAgency.id : null;
    fetchSummary(agId, showAllAgencies)
      .then((r) => setSummary(r.data))
      .catch(() => {});
  }, [activeTab, graphKey, currentAgency, showAllAgencies]);

  const refreshGraph = () => setGraphKey((k) => k + 1);

  const handleSelectCaseFromLeaderboard = (caseObj) => {
    setSelectedCaseForGraph(caseObj);
    setActiveTab('graph');
  };

  return (
    <div className="min-h-screen bg-aiio-900 flex flex-col">
      {/* Header */}
      <header className="glass border-b border-indigo-500/20 px-6 py-3 flex items-center justify-between z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Shield className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold gradient-text tracking-tight">AI-IO</h1>
            <p className="text-[10px] text-aiio-400 uppercase tracking-widest">AI Investigation Officer (Identity & Provenance Pass)</p>
          </div>
        </div>

        {/* Nav Tabs */}
        <nav className="flex gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                if (tab.id !== 'graph') setSelectedCaseForGraph(null);
                setActiveTab(tab.id);
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all
                ${
                  activeTab === tab.id
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-aiio-400 hover:text-aiio-200 hover:bg-aiio-800'
                }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Stats badges */}
        {summary && (
          <div className="flex gap-3 text-xs">
            <div className="glass-card px-3 py-1.5 flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              <span className="text-aiio-300">{summary.total_entities} entities</span>
            </div>
            <div className="glass-card px-3 py-1.5 flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-aiio-300">{summary.total_relationships} links</span>
            </div>
            {summary.pending_aliases > 0 && (
              <div className="glass-card px-3 py-1.5 flex items-center gap-1.5 border-amber-500/30">
                <AlertTriangle className="w-3 h-3 text-amber-400" />
                <span className="text-amber-300">{summary.pending_aliases} pending</span>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Station Session Identity Selector Bar */}
      <IdentitySelector
        agencies={agencies}
        currentAgency={currentAgency}
        onAgencyChange={setCurrentAgency}
        showAllAgencies={showAllAgencies}
        onToggleShowAll={setShowAllAgencies}
      />

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        {activeTab === 'cases' && (
          <CaseLeaderboard
            currentAgency={currentAgency}
            showAllAgencies={showAllAgencies}
            onSelectCase={handleSelectCaseFromLeaderboard}
          />
        )}

        {activeTab === 'graph' && (
          <>
            <div className="flex-1 relative">
              <GraphView
                key={`${graphKey}-${selectedCaseForGraph ? selectedCaseForGraph.id : 'all'}`}
                selectedCase={selectedCaseForGraph}
                onNodeClick={setSelectedNode}
                onEdgeClick={setSelectedEdge}
              />
            </div>
            <Sidebar
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              onClose={() => {
                setSelectedNode(null);
                setSelectedEdge(null);
              }}
              onShowEvidence={setEvidenceModal}
            />
          </>
        )}

        {activeTab === 'upload' && (
          <UploadPanel
            currentAgency={currentAgency}
            onUploadComplete={refreshGraph}
          />
        )}

        {activeTab === 'alias' && <AliasPanel onUpdate={refreshGraph} />}

        {activeTab === 'intel' && (
          <IntelPanel
            currentAgency={currentAgency}
            showAllAgencies={showAllAgencies}
            onShowEvidence={setEvidenceModal}
          />
        )}
      </main>

      {/* Evidence Modal */}
      {evidenceModal && (
        <EvidenceModal data={evidenceModal} onClose={() => setEvidenceModal(null)} />
      )}
    </div>
  );
}

