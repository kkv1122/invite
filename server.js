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
                operation: "addOrUpdate",
                path: `event/${clientName}/config.json`,
                content: new Blob([configJson], { type: 'application/json' })
            });
        }

        // 2. Add uploaded files
        if (req.files && req.files.caricature) {
            operations.push({
                operation: "addOrUpdate",
                path: `event/${clientName}/caricature.png`,
                content: new Blob([req.files.caricature[0].buffer])
            });
        }

        if (req.files && req.files.backgroundMusic) {
            operations.push({
                operation: "addOrUpdate",
                path: `event/${clientName}/background.mp3`,
                content: new Blob([req.files.backgroundMusic[0].buffer])
            });
        }

        // Commit to Hugging Face
        const commitInfo = await commit({
            repo: { type: "space", name: "KVEvenTech/invite" },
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

app.get('/', (req, res) => {
    res.redirect('/admin/index.html');
});

// Serve static files (this serves assets, admin portal, etc.)
app.use(express.static(__dirname));

const fs = require('fs');
const path = require('path');

// Dynamic routing for the unified React Frontend Engine
app.get(['/event/:clientName', '/event/:clientName/*'], (req, res, next) => {
    // Exclude API or static file requests (e.g. .css, .js, .png, .json)
    if (req.path.includes('.')) {
        return next();
    }

    const clientName = req.params.clientName;
    const indexPath = path.join(__dirname, 'index.html');
    const configPath = path.join(__dirname, 'event', clientName, 'config.json');

    fs.readFile(indexPath, 'utf8', (err, htmlData) => {
        if (err) return res.status(500).send('Error reading index.html');

        // Try to read client config to inject Open Graph tags
        fs.readFile(configPath, 'utf8', (err, configDataStr) => {
            if (!err) {
                try {
                    const config = JSON.parse(configDataStr);
                    const title = `${config.brideName}'s Invitation`;
                    const description = config.intro?.sequenceInvite || 'You are invited to celebrate with us.';
                    const ogImage = `https://kveventech-invite.hf.space/event/${clientName}/caricature.png`;
                    
                    // Replace generic tags with specific tags
                    htmlData = htmlData.replace(/<title>.*<\/title>/, `<title>${title}</title>`);
                    htmlData = htmlData.replace(/content="Jane Doe's Main Ceremony"/g, `content="${title}"`);
                    htmlData = htmlData.replace(/content="https:\/\/kveventech-invite\.hf\.space\/event\/demo\/og-image-invite\.jpg"/g, `content="${ogImage}"`);
                    htmlData = htmlData.replace(/content="https:\/\/kveventech-invite\.hf\.space\/event\/demo\/"/g, `content="https://kveventech-invite.hf.space/event/${clientName}/"`);
                } catch (e) {
                    console.error("Error parsing config for OG tags", e);
                }
            }
            res.send(htmlData);
        });
    });
});

app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
