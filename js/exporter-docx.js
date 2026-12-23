(function(global) {
    'use strict';

    // Pure-JS Minimal Store ZIP Builder for Genuine OpenXML (.docx) Files (No external library needed)
    const crcTable = (function() {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            }
            table[n] = c >>> 0;
        }
        return table;
    })();

    function crc32(bytes) {
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) {
            crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
        }
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    function encodeUtf8(str) {
        return new TextEncoder().encode(String(str || ''));
    }

    function createZipUint8Array(entries) {
        const localParts = [];
        const centralParts = [];
        let offset = 0;

        entries.forEach(entry => {
            const nameBytes = encodeUtf8(entry.name);
            const dataBytes = typeof entry.data === 'string' ? encodeUtf8(entry.data) : entry.data;
            const crc = crc32(dataBytes);
            const size = dataBytes.length;

            // Local file header (30 bytes + filename)
            const localHeader = new ArrayBuffer(30);
            const lv = new DataView(localHeader);
            lv.setUint32(0, 0x04034B50, true);
            lv.setUint16(4, 20, true);
            lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
            lv.setUint16(8, 0, true);      // Method 0: Store
            lv.setUint16(10, 0, true);
            lv.setUint16(12, 0, true);
            lv.setUint32(14, crc, true);
            lv.setUint32(18, size, true);
            lv.setUint32(22, size, true);
            lv.setUint16(26, nameBytes.length, true);
            lv.setUint16(28, 0, true);

            const localHeaderBytes = new Uint8Array(localHeader);
            localParts.push(localHeaderBytes, nameBytes, dataBytes);

            // Central directory header (46 bytes + filename)
            const centralHeader = new ArrayBuffer(46);
            const cv = new DataView(centralHeader);
            cv.setUint32(0, 0x02014B50, true);
            cv.setUint16(4, 20, true);
            cv.setUint16(6, 20, true);
            cv.setUint16(8, 0x0800, true);
            cv.setUint16(10, 0, true);
            cv.setUint16(12, 0, true);
            cv.setUint16(14, 0, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, size, true);
            cv.setUint32(24, size, true);
            cv.setUint16(28, nameBytes.length, true);
            cv.setUint16(30, 0, true);
            cv.setUint16(32, 0, true);
            cv.setUint16(34, 0, true);
            cv.setUint16(36, 0, true);
            cv.setUint32(38, 0, true);
            cv.setUint32(42, offset, true);

            centralParts.push(new Uint8Array(centralHeader), nameBytes);
            offset += 30 + nameBytes.length + size;
        });

        let centralSize = 0;
        centralParts.forEach(p => { centralSize += p.length; });

        const eocd = new ArrayBuffer(22);
        const ev = new DataView(eocd);
        ev.setUint32(0, 0x06054B50, true);
        ev.setUint16(4, 0, true);
        ev.setUint16(6, 0, true);
        ev.setUint16(8, entries.length, true);
        ev.setUint16(10, entries.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);
        ev.setUint16(20, 0, true);

        const totalLength = offset + centralSize + 22;
        const out = new Uint8Array(totalLength);
        let pos = 0;
        localParts.forEach(p => { out.set(p, pos); pos += p.length; });
        centralParts.forEach(p => { out.set(p, pos); pos += p.length; });
        out.set(new Uint8Array(eocd), pos);
        return out;
    }

    function escapeXml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    function wPara(text, options = {}) {
        const sizeHalfPt = options.size ? options.size * 2 : 21; // 10.5pt default
        const colorHex = (options.color || '1E293B').replace('#', '');
        const boldXml = options.bold ? '<w:b/>' : '';
        const italicXml = options.italic ? '<w:i/>' : '';
        const spaceBefore = options.spaceBefore != null ? options.spaceBefore : 40;
        const spaceAfter = options.spaceAfter != null ? options.spaceAfter : 80;
        const borderXml = options.bottomBorder
            ? `<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${colorHex}"/></w:pBdr>`
            : '';
        const indentXml = options.bullet ? '<w:ind w:left="360"/>' : '';

        return `<w:p><w:pPr>${borderXml}${indentXml}<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Nirmala UI"/>${boldXml}${italicXml}<w:color w:val="${colorHex}"/><w:sz w:val="${sizeHalfPt}"/><w:szCs w:val="${sizeHalfPt}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
    }

    function buildDocxBytes(paragraphsXml) {
        const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

        const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

        const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

        const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850"/></w:sectPr>
  </w:body>
</w:document>`;

        return createZipUint8Array([
            { name: '[Content_Types].xml', data: contentTypes },
            { name: '_rels/.rels', data: rels },
            { name: 'word/_rels/document.xml.rels', data: docRels },
            { name: 'word/document.xml', data: documentXml }
        ]);
    }

    function generateResumeDocxBytes(resumeData, accentColor = '#4F46E5') {
        const p = resumeData?.personalInfo || {};
        const accent = String(accentColor || '#4F46E5').replace('#', '') || '4F46E5';
        const parts = [];

        parts.push(wPara(p.fullName || 'Your Name', { size: 20, bold: true, color: '0F172A', spaceBefore: 0, spaceAfter: 40 }));
        if (p.jobTitle) parts.push(wPara(p.jobTitle, { size: 12, bold: true, color: accent, spaceBefore: 0, spaceAfter: 80 }));

        const contacts = [p.email, p.phone, p.linkedin, p.github, p.website, p.address].filter(Boolean).join('  |  ');
        if (contacts) parts.push(wPara(contacts, { size: 9.5, color: '475569', spaceBefore: 0, spaceAfter: 160 }));

        if (resumeData?.summary) {
            parts.push(wPara('PROFESSIONAL SUMMARY', { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 120, spaceAfter: 80 }));
            parts.push(wPara(resumeData.summary, { size: 10 }));
        }

        if (Array.isArray(resumeData?.skills) && resumeData.skills.length > 0) {
            parts.push(wPara('SKILLS', { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 120, spaceAfter: 80 }));
            parts.push(wPara(resumeData.skills.join(' • '), { size: 10 }));
        }

        if (Array.isArray(resumeData?.experience) && resumeData.experience.some(e => e.jobTitle || e.company)) {
            parts.push(wPara('WORK EXPERIENCE', { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 140, spaceAfter: 80 }));
            resumeData.experience.forEach(e => {
                if (!e.jobTitle && !e.company) return;
                const dates = [e.startDate, e.endDate].filter(Boolean).join(' - ');
                parts.push(wPara(`${e.jobTitle || ''} ${e.company ? `— ${e.company}` : ''} ${dates ? `(${dates})` : ''}`.trim(), { size: 10.5, bold: true, spaceBefore: 80, spaceAfter: 40 }));
                String(e.description || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(line => {
                    parts.push(wPara(`• ${line.replace(/^[-*•▪]\s*/, '')}`, { size: 9.5, bullet: true, spaceBefore: 20, spaceAfter: 40 }));
                });
            });
        }

        if (Array.isArray(resumeData?.projects) && resumeData.projects.some(pr => pr.title)) {
            parts.push(wPara('PROJECTS', { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 140, spaceAfter: 80 }));
            resumeData.projects.forEach(pr => {
                if (!pr.title) return;
                parts.push(wPara(`${pr.title}${pr.tools ? ` (${pr.tools})` : ''}`, { size: 10.5, bold: true, spaceBefore: 80, spaceAfter: 40 }));
                String(pr.description || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(line => {
                    parts.push(wPara(`• ${line.replace(/^[-*•▪]\s*/, '')}`, { size: 9.5, bullet: true, spaceBefore: 20, spaceAfter: 40 }));
                });
            });
        }

        if (Array.isArray(resumeData?.education) && resumeData.education.some(ed => ed.degree || ed.institution)) {
            parts.push(wPara('EDUCATION', { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 140, spaceAfter: 80 }));
            resumeData.education.forEach(ed => {
                if (!ed.degree && !ed.institution) return;
                const dates = [ed.startDate, ed.endDate].filter(Boolean).join(' - ');
                parts.push(wPara(`${ed.degree || ''} — ${ed.institution || ''} ${dates ? `(${dates})` : ''}`.trim(), { size: 10, bold: true, spaceBefore: 60, spaceAfter: 30 }));
                if (ed.gpa) parts.push(wPara(`GPA / Score: ${ed.gpa}`, { size: 9.5, color: '475569' }));
            });
        }

        if (Array.isArray(resumeData?.certifications) && resumeData.certifications.some(c => c.name)) {
            parts.push(wPara('CERTIFICATIONS', { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 120, spaceAfter: 80 }));
            resumeData.certifications.forEach(c => {
                if (!c.name) return;
                parts.push(wPara(`${c.name}${c.organization ? ` — ${c.organization}` : ''}${c.date ? ` (${c.date})` : ''}`, { size: 9.5 }));
            });
        }

        if (Array.isArray(resumeData?.customSections)) {
            resumeData.customSections.forEach(cs => {
                if (!cs.title) return;
                parts.push(wPara(cs.title.toUpperCase(), { size: 11, bold: true, color: accent, bottomBorder: true, spaceBefore: 120, spaceAfter: 80 }));
                String(cs.content || cs.description || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(line => {
                    parts.push(wPara(`• ${line.replace(/^[-*•▪]\s*/, '')}`, { size: 9.5, bullet: true }));
                });
            });
        }

        return buildDocxBytes(parts.join('\n'));
    }

    function generateCoverLetterDocxBytes(clData, accentColor = '#4F46E5') {
        const accent = String(accentColor || '#4F46E5').replace('#', '') || '4F46E5';
        const parts = [];
        parts.push(wPara(clData.senderName || 'Your Name', { size: 18, bold: true, color: '0F172A', spaceAfter: 30 }));
        if (clData.senderTitle) parts.push(wPara(clData.senderTitle, { size: 11, bold: true, color: accent, spaceAfter: 40 }));
        if (clData.senderContact) parts.push(wPara(clData.senderContact, { size: 9.5, color: '475569', bottomBorder: true, spaceAfter: 160 }));
        if (clData.date) parts.push(wPara(clData.date, { size: 10, color: '64748B', spaceAfter: 100 }));
        if (clData.recipient || clData.company) parts.push(wPara([clData.recipient, clData.company].filter(Boolean).join('\n'), { size: 10.5, bold: true, spaceAfter: 120 }));
        parts.push(wPara(`Re: Application for ${clData.role || 'Position'}`, { size: 10.5, bold: true, color: accent, spaceAfter: 140 }));
        parts.push(wPara(`Dear ${clData.recipient || 'Hiring Manager'},`, { size: 10.5, spaceAfter: 100 }));
        String(clData.body || '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean).forEach(para => {
            parts.push(wPara(para, { size: 10.5, spaceAfter: 120 }));
        });
        return buildDocxBytes(parts.join('\n'));
    }

    global.CAREER_DOCX_EXPORTER = {
        generateResumeDocxBytes,
        generateCoverLetterDocxBytes
    };
})(typeof window !== 'undefined' ? window : globalThis);
