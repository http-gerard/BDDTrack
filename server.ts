import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import axios from 'axios';
import dotenv from 'dotenv';
import { Resend } from 'resend';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // ActiveCampaign API Endpoint
  app.post('/api/activecampaign', async (req, res) => {
    const { email, name, company, phone, totalScore, answers } = req.body;
    
    const AC_URL = process.env.ACTIVECAMPAIGN_URL;
    const AC_KEY = process.env.ACTIVECAMPAIGN_KEY;
    const AC_LIST_ID = process.env.ACTIVECAMPAIGN_LIST_ID; // The ID of the list to add contacts to
    const AC_TAG_NAME = "SalesCheck";

    if (!AC_URL || !AC_KEY) {
      console.warn('ActiveCampaign credentials missing in environment variables.');
      return res.status(500).json({ error: 'ActiveCampaign setup incomplete.' });
    }

    try {
      const headers = {
        'Api-Token': AC_KEY,
        'Content-Type': 'application/json'
      };

      // 1. Create or Update Contact
      const contactRes = await axios.post(`${AC_URL}/api/3/contact/sync`, {
        contact: {
          email,
          firstName: name.split(' ')[0] || '',
          lastName: name.split(' ').slice(1).join(' ') || '',
          phone
        }
      }, { headers });

      const contactId = contactRes.data.contact.id;

      // 2. Ensure Tag "SalesCheck" exists and get its ID
      let tagId;
      try {
        // First, search for the tag
        const tagsRes = await axios.get(`${AC_URL}/api/3/tags?search=${encodeURIComponent(AC_TAG_NAME)}`, { headers });
        const existingTag = tagsRes.data.tags.find((t: any) => t.tag === AC_TAG_NAME);
        
        if (existingTag) {
          tagId = existingTag.id;
        } else {
          // Try to create it
          try {
            const createTagRes = await axios.post(`${AC_URL}/api/3/tags`, {
              tag: { tag: AC_TAG_NAME, tagType: "contact", description: "Sales Scan Lead" }
            }, { headers });
            tagId = createTagRes.data.tag.id;
          } catch (createError: any) {
            // If creation fails with duplicate, search again more broadly
            const errorMsg = createError.response?.data?.errors?.[0]?.title || createError.response?.data?.error || "";
            if (errorMsg.toLowerCase().includes('duplicate') || createError.response?.status === 400) {
              const allTagsRes = await axios.get(`${AC_URL}/api/3/tags?limit=100`, { headers });
              const foundTag = allTagsRes.data.tags.find((t: any) => t.tag === AC_TAG_NAME);
              if (foundTag) {
                tagId = foundTag.id;
              } else {
                throw createError;
              }
            } else {
              throw createError;
            }
          }
        }
      } catch (error: any) {
        console.error('ActiveCampaign Tag Error:', error.response?.data || error.message);
      }

      // 3. Add Tag to Contact
      if (tagId) {
        await axios.post(`${AC_URL}/api/3/contactTags`, {
          contactTag: { contact: contactId, tag: tagId }
        }, { headers }).catch(e => console.error('Error adding tag:', e.response?.data || e.message));
      }

      // 4. Add to List if List ID is provided
      if (AC_LIST_ID) {
        await axios.post(`${AC_URL}/api/3/contactLists`, {
          contactList: {
            list: AC_LIST_ID,
            contact: contactId,
            status: 1 // 1 = Active
          }
        }, { headers });
      }

      // 5. Add Note with Score
      await axios.post(`${AC_URL}/api/3/notes`, {
        note: {
          note: `Sales Check Score: ${totalScore}%. Bedrijf: ${company}. Status: Lead.`,
          relid: contactId,
          reltype: "Subscriber"
        }
      }, { headers });

      res.json({ success: true, contactId });
    } catch (error: any) {
      console.error('ActiveCampaign Error:', error.response?.data || error.message);
      res.status(500).json({ error: 'Failed to sync with ActiveCampaign.' });
    }
  });

  // Appointment API Endpoint
  app.post('/api/appointment', async (req, res) => {
    const { email, name, company, phone, appointmentTime } = req.body;

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.warn('RESEND_API_KEY missing in environment variables.');
      return res.status(500).json({ error: 'Email service setup incomplete.' });
    }

    if (!apiKey.startsWith('re_')) {
      console.warn('RESEND_API_KEY does not seem to be a valid Resend key (should start with re_).');
    }

    try {
      // Using direct axios call to avoid SDK issues
      const response = await axios.post('https://api.resend.com/emails', {
        from: 'onboarding@resend.dev',
        to: 'pannenkoekenheld@outlook.com',
        subject: `Nieuwe Afspraak Aanvraag: ${name}`,
        html: `
          <h1>Nieuwe Afspraak Aanvraag</h1>
          <p><strong>Naam:</strong> ${name}</p>
          <p><strong>E-mail:</strong> ${email}</p>
          <p><strong>Bedrijf:</strong> ${company}</p>
          <p><strong>Telefoon:</strong> ${phone}</p>
          <p><strong>Voorkeursmoment:</strong> ${appointmentTime}</p>
          <hr />
          <p>Deze aanvraag is verstuurd via de SalesWise SalesCheck.</p>
        `,
      }, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        }
      });

      res.json({ success: true, data: response.data });
    } catch (error: any) {
      const errorData = error.response?.data || error.message;
      console.error('Appointment Email Error:', errorData);
      res.status(500).json({ 
        error: 'Failed to send appointment email.',
        details: errorData
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
