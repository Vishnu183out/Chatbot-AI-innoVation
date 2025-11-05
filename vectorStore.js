import { Pinecone } from '@pinecone-database/pinecone';
import dotenv from 'dotenv';
dotenv.config();

const pinecone = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY,
});

const index = pinecone.index(process.env.PINECONE_INDEX);

//  Upsert vectors with metadata (supports PDFs, Images, Videos)
export async function upsertVectors(documents) {
  const vectors = documents.map((doc, i) => {
    const metadata = doc.metadata || {};

    return {
      id: doc.id || `doc_${i}`,
      values: doc.values,
      metadata: {
        path: metadata.path || '',
        url: metadata.url?.trim() || '',
        title: metadata.title || '',
        text: metadata.text || '',
        preview: metadata.preview || '',
        fullText: metadata.text || '',
        source: metadata.source || '',
        pdf: metadata.pdf === true,

        // Store image + video arrays safely
        images: Array.isArray(metadata.images)
          ? JSON.stringify(metadata.images)
          : typeof metadata.images === 'string'
            ? metadata.images
            : JSON.stringify([]),

        videos: Array.isArray(metadata.videos)
          ? JSON.stringify(metadata.videos)
          : typeof metadata.videos === 'string'
            ? metadata.videos
            : JSON.stringify([]),
      }
    };
  });

  await index.upsert(vectors);
}

// Query similar vectors
export async function querySimilarVectors(embedding, topK = 5) {
  try {
    const queryResult = await index.query({
      vector: embedding,
      topK,
      includeMetadata: true,
    });

    return queryResult.matches.map(m => {
      const metadata = m.metadata || {};
      return {
        ...metadata,

        //  Parse arrays safely
        images: safeParse(metadata.images),
        videos: safeParse(metadata.videos),

        pdf: metadata.pdf === true
      };
    });
  } catch (err) {
    console.error('Error during query:', err.message);
    return [];
  }
}

// Helper for parsing JSON safely
function safeParse(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
