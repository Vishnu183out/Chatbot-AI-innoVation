import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import serverless from 'serverless-http';

import { fetchContent } from '../aemFetcher.js';
import { embedText } from '../embedder.js';
import { upsertVectors } from '../vectorStore.js';
import { handleQuery } from '../queryHandler.js';

dotenv.config();
const app = express();

// Apply CORS middleware globally
app.use(cors({
  origin: [
    'http://localhost:8080',
    'http://localhost:4502',
    'https://author-p127270-e1713202.adobeaemcloud.com',
    'https://publish-p127270-e1713202.adobeaemcloud.com'
  ],
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  credentials: true
}));

app.options('/query', cors());
app.use(express.json());

// 🔹 Root route
app.get('/', (req, res) => {
  res.json({ message: 'Hello from the Vercel serverless app!!' });
});

// 🔹 GET query test
app.get('/query', (req, res) => {
  res.json({ success: true });
});

// 🔹 Ingest AEM content (HTML + PDF)
app.post('/ingest', async (req, res) => {
  try {
    const contentList = await fetchContent();
    if (!Array.isArray(contentList)) {
      return res.status(500).json({
        error: 'Ingest failed',
        details: 'Content list is not an array'
      });
    }

    const withEmbeddings = await Promise.all(
      contentList.flatMap((item, i) => {
        const htmlText = item.text?.trim() || '';
        const title = item.title?.trim() || '';
        const url = item.url?.trim() || '';
        const path = item.path?.trim() || '';
        const images = Array.isArray(item.images) ? item.images : [];
        const videos = Array.isArray(item.videos) ? item.videos : [];
        const docs = [];

        if (htmlText && path) {
          docs.push((async () => {
            const embedding = await embedText(htmlText);
            return {
              id: path.replace('/content/', ''),
              values: embedding,
              metadata: {
                path,
                url,
                title,
                text: htmlText,
                preview: htmlText.slice(0, 100),
                images,
                videos
              }
            };
          })());
        }

        if (Array.isArray(item.pdfs)) {
          item.pdfs.forEach((pdf, j) => {
            const pdfText = pdf.text?.trim();
            const pdfUrl = pdf.url?.trim();
            if (pdfText && pdfUrl) {
              docs.push((async () => {
                const embedding = await embedText(pdfText);
                return {
                  id: `pdf_${i}_${j}`,
                  values: embedding,
                  metadata: {
                    path: pdfUrl,
                    url: pdfUrl,
                    title: title || 'PDF Document',
                    text: pdfText,
                    preview: pdfText.slice(0, 100),
                    pdf: true,
                    images,
                    videos
                  }
                };
              })());
            }
          });
        }

        return docs;
      })
    );

    const validDocs = withEmbeddings.filter(Boolean);
    await upsertVectors(validDocs);

    res.json({
      status: 'Content ingested successfully!',
      count: validDocs.length
    });
  } catch (error) {
    console.error('Ingest failed:', error.message);
    res.status(500).json({ error: 'Ingest failed', details: error.message });
  }
});

// 🔹 Query endpoint
app.post('/query', async (req, res) => {
  const { question } = req.body;
  if (!question || typeof question !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid question' });
  }

  console.time('vector-query');
  const result = await handleQuery(question);
  console.timeEnd('vector-query');
  res.send(result);
});

// ❌ REMOVE app.listen()
// ✅ Instead, export for Vercel serverless handler
export const handler = serverless(app);
export default app;
