# 🛡️ AI-IO — AI Investigation Officer
> **Smart India Hackathon Working Prototype**  
> An AI-powered criminal network intelligence system for extracting entities from messy police case files, building live relationship graphs, discovering hidden connection bridges between suspects, and providing non-repudiable evidence provenance for every lead.

---

## 🚀 Quick Setup & How to Run

### Prerequisites
- Python 3.9+ installed
- Node.js 18+ installed

---

### Step 1: Backend Setup (Flask + SQLite/MySQL)

1. Open your terminal in the project directory:
   ```bash
   cd backend
   ```

2. Activate your virtual environment (if using one):
   ```powershell
   # Windows PowerShell
   .\venv\Scripts\Activate
   ```

3. Install required Python packages:
   ```bash
   pip install -r requirements.txt
   ```

4. Seed the synthetic demo database (creates tables & populates FIRs, CDRs, and transactions):
   ```bash
   python seed_db.py
   ```

5. Run the Flask backend server:
   ```bash
   python app.py
   ```
   *The Flask API will start at `http://localhost:5000`.*

---

### Step 2: Frontend Setup (React + Vite + Tailwind)

1. Open a second terminal window in the project directory:
   ```bash
   cd frontend
   ```

2. Install Node dependencies:
   ```bash
   npm install
   ```

3. Start the Vite development server:
   ```bash
   npm run dev
   ```
   *The React interface will start at `http://localhost:5173`.*

---

## 🎬 2-Minute Live Demo Script for Hackathon Judges

Follow this step-by-step walkthrough to present AI-IO live in 2 minutes:

### ⏱️ 0:00 – 0:30 | The Core Problem & Graph View
1. Open `http://localhost:5173`. Point out the dark tactical **Network Graph Canvas**.
2. **Explain**: *"Investigators deal with fragmented data — text FIRs, call detail logs, bank statements. AI-IO parses these documents and builds a live, unified network graph."*
3. Hover over node **"Vikram Sharma"** (Red Person node) and click it to open the **Entity Inspector** on the right.
4. Highlight the **Investigation Priority Score**: *"Notice how Vikram Sharma has a 75+ Priority Score based on betweenness centrality, degree, and multi-case connections — explicitly labeled as an investigative lead, never a guilt decision."*

### ⏱️ 0:30 – 1:00 | Evidence Traceability & Non-Repudiation
1. Click **"Why this score?"** under the Priority Score to show the breakdown.
2. In the Entity Inspector, click one of the items under **"Evidence Trace"** (e.g. `fir_case_001.txt`).
3. Point out the **Evidence Provenance Modal**: *"Every single entity and relationship link traces back to the exact source file and line number. There are zero unexplained AI claims."*

### ⏱️ 1:00 – 1:30 | Hidden Bridge & Intelligence Discovery
1. Switch to the **Intelligence** tab at the top.
2. Click **Hidden Bridges**. Highlight **"Anand Verma"**:
   *"Anand Verma has very few direct criminal records, but sits directly between the North Delhi Hawala cluster and the South Delhi Robbery gang. If Anand Verma is removed, the two syndicates become completely disconnected."*
3. Click **Cross-Case Connections** to show how Case `FIR/2024/ND/00147` and Case `FIR/2024/ND/00163` share vehicle `DL01AB1234`.

### ⏱️ 1:30 – 2:00 | Human-in-the-Loop Alias Resolution
1. Switch to the **Alias Resolution** tab.
2. Show the pending candidate pair: **"Vikram Sharma"** vs **"Vikramaditya Sharma"**.
3. **Explain**: *"AI-IO never auto-merges suspects based on name similarity alone. It flags candidates ONLY if they share corroborating evidence — in this case, phone `9876543210`."*
4. Click **"Confirm & Merge"**.
5. Switch back to the **Network Graph** tab — point out how the graph dynamically re-synthesizes, merging the two aliases into a single unified suspect node!

---

## 🏗️ System Architecture & Database Schema

### Database Tables (MySQL / SQLite)
- **`source_records`**: Provenance anchor (`id`, `source_type`, `source_file`, `record_index`, `raw_content`, `record_date`).
- **`entities`**: Graph nodes (`id`, `entity_type`, `value`, `confidence`, `source_record_id`).
- **`relationships`**: Graph edges (`id`, `entity_a_id`, `entity_b_id`, `relationship_type`, `source_record_id`).
- **`alias_matches`**: Lead queue (`id`, `entity_a_id`, `entity_b_id`, `similarity_score`, `shared_identifier`, `status`).

---

## 📜 Key Principles
1. **Lead Generation, Never Conclusions**: Surfaces leads for human investigators to verify.
2. **Mandatory Evidence Chain**: Zero black-box outputs; every node/edge has a direct link to raw text.
3. **Human-in-the-Loop Verification**: Alias resolution requires human investigator confirmation before graph merging.
