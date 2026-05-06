# Freight Flick Starter Codebase

## 1. Running the Backend
1. Open a terminal in the `backend` folder.
2. Setup a virtual environment (optional but recommended):
   ```bash
   python -m venv venv
   .\venv\Scripts\activate
   ```
3. Install requirements:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the server:
   ```bash
   uvicorn main:app --reload
   ```
*Note: The SQLite database `freightflick.db` will be created automatically on startup.*

## 2. Loading the Chrome Extension
1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **"Developer mode"** in the top right corner.
3. Click **"Load unpacked"** and select the `extension` folder located in this project.

## 3. Testing it Out
1. Ensure the Python backend is running on port 8000.
2. Click the Freight Flick extension icon to open the popup, set a high minimum rate, and click **Save Preferences**.
3. Go to a load board (like DAT) or a mock HTML page that has the correct DOM classes (`.load-row-class`, `.rate-class`, etc.). Let me know if you need a mock HTML file for testing!
4. Watch the loads highlight in green, the call buttons appear, and desktop notifications trigger for high-paying loads!

demo1@freightflick.com
demo