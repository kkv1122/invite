const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { commit } = require('@huggingface/hub');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 7860; // HF Spaces uses 7860

// Configure Multer for in-memory file uploads
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());

// Secure admin route (Basic Auth placeholder, can be enhanced)
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

app.post('/api/auth', (req, res) => {
    if (req.body.password === ADMIN_PASSWORD) {
        res.json({ success: true, token: 'temp-admin-token' });
    } else {
        res.status(401).json({ success: false, error: 'Invalid password' });
    }
});

// The Publish API: Receives files and config, commits them to Hugging Face
app.post('/api/publish', upload.fields([
    { name: 'caricature', maxCount: 1 },
    { name: 'backgroundMusic', maxCount: 1 }
]), async (req, res) => {
    // Check simple token
    if (req.headers.authorization !== 'Bearer temp-admin-token') {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const clientName = req.body.clientName;
        if (!clientName) return res.status(400).json({ error: 'clientName is required' });

        const configJson = req.body.configJson;
        
        const operations = [];

        // 1. Add config.json
        if (configJson) {
            operations.push({
                operation: "add",
                path: `event/${clientName}/config.json`,
                content: new Blob([configJson], { type: 'application/json' })
            });
        }

        // 2. Add uploaded files
        if (req.files && req.files.caricature) {
            operations.push({
                operation: "add",
                path: `event/${clientName}/caricature.png`,
                content: new Blob([req.files.caricature[0].buffer])
            });
        }

        if (req.files && req.files.backgroundMusic) {
            operations.push({
                operation: "add",
                path: `event/${clientName}/background.mp3`,
                content: new Blob([req.files.backgroundMusic[0].buffer])
            });
        }

        // Commit to Hugging Face
        const commitInfo = await commit({
            repo: "KVEvenTech/invite",
            credentials: { accessToken: process.env.HF_TOKEN },
            title: `Auto-Deploy: Generated new invitation for ${clientName}`,
            operations: operations
        });

        res.json({ success: true, url: `/event/${clientName}/`, commit: commitInfo });

    } catch (error) {
        console.error("Deploy Error:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Serve static files for the actual invitations and the maker portal
app.use(express.static(__dirname));

app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
