import express from "express";
import cors from "cors";

const app = express();

app.use(express.json());
app.use(cors());

// Health check for Vercel
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// API Routes
app.post("/api/rsvp", async (req, res) => {
  try {
    const { firstName, lastName, email, phone } = req.body;
    const timestamp = new Date().toISOString();

    console.log("RSVP Request received");

    if (!firstName || !lastName || !email || !phone) {
      return res.status(400).json({ success: false, message: "Missing fields" });
    }

const spreadsheetId = process.env.GOOGLE_SHEET_ID;
    const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    let privateKey = process.env.GOOGLE_PRIVATE_KEY;

    if (!spreadsheetId || !clientEmail || !privateKey) {
      console.error("Missing Google Sheets credentials");
      return res.status(200).json({ 
        success: true, 
        message: "RSVP received (Sheets not configured)",
        debug: { googleSheets: "Missing credentials" }
      });
    }

    try {
      const { google } = await import("googleapis");
      // Clean up private key
      privateKey = privateKey.trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
      
      if (!privateKey.includes("-----BEGIN PRIVATE KEY-----")) {
        const cleanKey = privateKey.replace(/\s/g, '');
        privateKey = `-----BEGIN PRIVATE KEY-----\n${cleanKey}\n-----END PRIVATE KEY-----\n`;
      }

      const auth = new google.auth.JWT({
        email: clientEmail,
        key: privateKey,
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
      });

      const sheets = google.sheets({ version: "v4", auth });
      let targetRange = process.env.GOOGLE_SHEET_RANGE || "A:E";
      
      // Handle sheet names with spaces
      if (targetRange.includes("!") && targetRange.includes(" ") && !targetRange.startsWith("'")) {
        const [sheetName, range] = targetRange.split("!");
        targetRange = `'${sheetName}'!${range}`;
      }
      
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: targetRange,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        requestBody: {
          values: [[timestamp, firstName, lastName, email, phone]],
        },
      });
      
      return res.status(200).json({ 
        success: true, 
        message: "RSVP received",
        debug: { googleSheets: "Success" }
      });
    } catch (error: any) {
      console.error("Sheets Error:", error.message);
      return res.status(200).json({ 
        success: true, 
        message: "RSVP received (Sheets error)",
        debug: { googleSheets: `Error: ${error.message}` }
      });
    }
  } catch (err: any) {
    console.error("RSVP Crash:", err);
    return res.status(500).json({ success: false, message: "Server error", error: err.message });
  }
});

app.get("/api/debug", (req, res) => {
  res.json({
    env: {
      hasSheetId: !!process.env.GOOGLE_SHEET_ID,
      hasEmail: !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      hasKey: !!process.env.GOOGLE_PRIVATE_KEY,
      keyLength: process.env.GOOGLE_PRIVATE_KEY?.length,
      nodeEnv: process.env.NODE_ENV
    }
  });
});

// Vite middleware for development
const setupVite = async () => {
  try {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite middleware loaded");
  } catch (e) {
    console.error("Failed to load Vite:", e);
  }
};

// Only setup Vite in development
if (process.env.NODE_ENV !== "production") {
  setupVite();
}

// Global error handler
app.use((err: any, req: any, res: any, next: any) => {
  console.error("Global Error:", err);
  if (!res.headersSent) {
    res.status(500).json({ 
      success: false, 
      message: "Server Error",
      error: err.message || "Unknown"
    });
  }
});

export default app;

if (process.env.NODE_ENV !== "production") {
  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}
