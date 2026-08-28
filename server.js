import "dotenv/config";
import cookieParser from "cookie-parser";



import express from "express";
import multer from "multer";
import { google } from "googleapis";
import { Readable } from "stream";

const app = express();
app.use(cookieParser());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

function oauthClient() {
  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  if (process.env.GOOGLE_REFRESH_TOKEN) {
    client.setCredentials({
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN
    });
  }

  return client;
}

function getDrive() {
  return google.drive({
    version: "v3",
    auth: oauthClient()
  });
}

function getCookie(req, name) {
  const cookies = req.headers.cookie || "";

  const match = cookies
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));

  return match ? decodeURIComponent(match.split("=")[1]) : "";
}

function allowed(req, res) {
  const accessCode =
    req.get("x-access-code") || getCookie(req, "class_notes_access");

  if (accessCode === process.env.GROUP_CODE) {
    res.cookie("class_notes_access", accessCode, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000
    });

    return true;
  }

  res.status(401).json({ error: "Incorrect group code." });
  return false;
}

function safeTitle(value) {
  return String(value || "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .slice(0, 80);
}

app.use(express.static("public"));

app.get("/connect-google", (req, res) => {
  const client = oauthClient();

  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/drive"]
  });

  res.redirect(url);
});

app.get("/oauth2callback", async (req, res) => {
  try {
    const client = oauthClient();
    const { tokens } = await client.getToken(req.query.code);

    res.send(`
      <h2>Google Drive connected</h2>
      <p>Copy this refresh token into your .env file:</p>
      <textarea style="width:95%;height:100px">${tokens.refresh_token}</textarea>
      <p>Set it as GOOGLE_REFRESH_TOKEN, save .env, then restart npm start.</p>
    `);
  } catch (error) {
    console.error(error);
    res.status(500).send("Google connection failed.");
  }
});

app.get("/api/notes", async (req, res) => {
  if (!allowed(req, res)) return;

  try {
    const result = await getDrive().files.list({
      q: `'${process.env.GOOGLE_DRIVE_FOLDER_ID}' in parents and mimeType = 'application/pdf' and trashed = false`,
      fields: "files(id,name,size,createdTime)",
      orderBy: "createdTime desc",
      pageSize: 100
    });

    res.json(result.data.files || []);
  } catch (error) {
    console.error("Google Drive list error:", error.message);
    res.status(500).json({
      error: "Could not load notes. Check the Google Drive connection."
    });
  }
});

app.post("/api/notes", upload.single("pdf"), async (req, res) => {
  if (!allowed(req, res)) return;

  const title = safeTitle(req.body.title);

  if (!title) {
    return res.status(400).json({ error: "Enter a note name." });
  }

  if (!req.file || req.file.mimetype !== "application/pdf") {
    return res.status(400).json({
      error: "Choose a PDF smaller than 50 MB."
    });
  }

  try {
    const result = await getDrive().files.create({
      requestBody: {
        name: `${title}.pdf`,
        parents: [process.env.GOOGLE_DRIVE_FOLDER_ID],
        mimeType: "application/pdf"
      },
      media: {
        mimeType: "application/pdf",
        body: Readable.from(req.file.buffer)
      },
      fields: "id,name,size,createdTime"
    });

    res.status(201).json(result.data);
  } catch (error) {
    console.error("Google Drive upload error:", error.message);
    res.status(500).json({
      error: "Could not save the PDF. Check the Google Drive connection."
    });
  }
});

app.get("/api/notes/:id/pdf", async (req, res) => {
  if (!allowed(req, res)) return;

  try {
    const result = await getDrive().files.get(
      { fileId: req.params.id, alt: "media" },
      { responseType: "stream" }
    );

    res.type("application/pdf");
    result.data.pipe(res);
  } catch (error) {
    console.error("Google Drive read error:", error.message);
    res.status(404).json({ error: "Note not found." });
  }
});

app.listen(process.env.PORT || 3000, () => {
  console.log("Class Notes is running at http://localhost:3000");
});
