import express from 'express';
const router = express.Router();

// You can replace this with your Google Docs URL or local file path
const DOCUMENTATION_URL = 'https://docs.google.com/document/d/your-doc-id/edit';

router.get('/documentation-url', (req, res) => {
  res.json({ url: DOCUMENTATION_URL });
});

export default router; 