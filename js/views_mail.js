/* ==========================================================================
   Comunello Qatar — View 0: Gmail API Backend Mail Dashboard
   Client-side Google Sign-In + Express /api/gmail/* backend proxy routes
   with in-memory Bearer token auth, full content & attachment preview/download,
   Reply, Reply All, and Forward (with attachment forwarding & uploads).
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var mailState = {
    activeLabel: 'INBOX',
    searchQuery: '',
    pageToken: '',
    nextPageToken: null,
    pageHistory: [],
    profile: null,
    labels: [],
    messages: [],
    selectedId: null,
    selectedDetail: null,
    viewMode: 'formatted',
    loadingList: false,
    loadingDetail: false,
    signingIn: false,
    backendHealthy: null,
    priorityFirst: true,
    rawMessages: [],
    lastError: ''
  };

  var SYSTEM_FOLDERS = [
    { id: 'INBOX', label: 'Inbox' },
    { id: 'STARRED', label: 'Starred' },
    { id: 'IMPORTANT', label: 'Important' },
    { id: 'SENT', label: 'Sent' },
    { id: 'DRAFT', label: 'Drafts' },
    { id: 'TRASH', label: 'Trash' }
  ];

  var QUICK_FILTERS = [
    { label: '.qa / .gov Priority', q: 'from:.qa OR from:.gov' },
    { label: 'Unread', q: 'is:unread' },
    { label: 'AMC', q: 'AMC' },
    { label: 'Lusail', q: 'Lusail' },
    { label: 'Barriers', q: 'barrier' },
    { label: 'Quotes', q: 'quote OR invoice' }
  ];

  function getMessagePriority(msg) {
    var Store = global.LoamStore;
    if (!Store || typeof Store.getDomainPriority !== 'function' || !msg) {
      return { level: 'standard', rank: 1, label: 'Standard', slaHours: 24, chipClass: '' };
    }
    var fromInfo = Store.getDomainPriority(msg.from || '');
    if (fromInfo.rank > 1) return fromInfo;
    return Store.getDomainPriority((msg.replyTo || '') + ' ' + (msg.subject || ''));
  }

  function applyMessagePrioritySort(rawList) {
    var Store = global.LoamStore;
    var tenant = Store && Store.getActiveTenant ? Store.getActiveTenant() : null;
    var enabled = mailState.priorityFirst && (!tenant || !tenant.security || tenant.security.domainPriorityEnabled !== false);
    var copy = (Array.isArray(rawList) ? rawList : []).map(function (m, idx) {
      return { msg: m, idx: idx, rank: enabled ? getMessagePriority(m).rank : 1 };
    });
    if (enabled) {
      copy.sort(function (a, b) {
        if (b.rank !== a.rank) return b.rank - a.rank;
        return a.idx - b.idx;
      });
    }
    return copy.map(function (entry) { return entry.msg; });
  }

  function getBridge() {
    return global.ComunelloGmail || null;
  }

  function formatShortDate(rawDate) {
    if (!rawDate) return '';
    var ts = Date.parse(rawDate);
    if (isNaN(ts)) return String(rawDate).slice(0, 16);
    var d = new Date(ts);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) +
      ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }

  function formatBytes(bytes) {
    var n = Number(bytes || 0);
    if (!n || n < 1024) return Math.max(1, n) + ' B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function extractSenderName(rawFrom) {
    var str = String(rawFrom || 'Unknown sender');
    var idx = str.indexOf('<');
    if (idx > 0) return str.slice(0, idx).replace(/["']/g, '').trim();
    return str;
  }

  function extractEmailAddress(raw) {
    var str = String(raw || '');
    var m = str.match(/<([^>]+)>/);
    return (m ? m[1] : str).trim();
  }

  function extractEmailListExcluding(rawList, excludeEmail) {
    var skip = String(excludeEmail || '').toLowerCase();
    var seen = {};
    var out = [];
    String(rawList || '')
      .split(',')
      .forEach(function (part) {
        var email = extractEmailAddress(part);
        var lower = email.toLowerCase();
        if (email && email.indexOf('@') !== -1 && lower !== skip && !seen[lower]) {
          seen[lower] = true;
          out.push(email);
        }
      });
    return out;
  }

  function buildQuotedText(detail) {
    var lines = String(detail.bodyText || detail.snippet || '').split('\n').slice(0, 120);
    var quoted = lines.map(function (line) { return '> ' + line; }).join('\n');
    return '\n\nOn ' + (detail.date || 'earlier') + ', ' + (detail.from || 'sender') + ' wrote:\n' + quoted;
  }

  function buildForwardText(detail) {
    return (
      '\n\n---------- Forwarded message ---------\n' +
      'From: ' + (detail.from || '') + '\n' +
      'Date: ' + (detail.date || '') + '\n' +
      'Subject: ' + (detail.subject || '') + '\n' +
      'To: ' + (detail.to || '') + '\n' +
      (detail.cc ? 'Cc: ' + detail.cc + '\n' : '') +
      '\n' +
      String(detail.bodyText || detail.snippet || '')
    );
  }

  function buildSandboxedSrcDoc(safeHtml) {
    return (
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src https: data:;">' +
      '<style>' +
        'html,body{margin:0;padding:16px 18px;background:#ffffff;color:#1e2a27;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;word-break:break-word;}' +
        'img{max-width:100%;height:auto;}' +
        'table{max-width:100%;border-collapse:collapse;}' +
        'pre{white-space:pre-wrap;overflow-x:auto;}' +
        'blockquote{margin:10px 0 10px 8px;padding-left:12px;border-left:2px solid #cbd2cf;color:#4f5c57;}' +
        'a{color:#764135;}' +
      '</style></head><body>' +
      safeHtml +
      '</body></html>'
    );
  }

  function isPreviewableMime(mimeType) {
    var m = String(mimeType || '').toLowerCase();
    return (
      m === 'image/png' ||
      m === 'image/jpeg' ||
      m === 'image/gif' ||
      m === 'image/webp' ||
      m === 'application/pdf' ||
      m === 'text/plain' ||
      m === 'text/csv' ||
      m === 'application/json'
    );
  }

  function readFileAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var res = String(reader.result || '');
        var commaIdx = res.indexOf(',');
        resolve({
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size || 0,
          contentBase64: commaIdx >= 0 ? res.slice(commaIdx + 1) : res
        });
      };
      reader.onerror = function () {
        reject(new Error('Failed to read file ' + file.name));
      };
      reader.readAsDataURL(file);
    });
  }

  function renderGoogleSignInButton(disabled) {
    return (
      '<button type="button" class="gsi-material-button" data-gmail-signin' + (disabled ? ' disabled' : '') + '>' +
        '<div class="gsi-material-button-state"></div>' +
        '<div class="gsi-material-button-content-wrapper">' +
          '<div class="gsi-material-button-icon">' +
            '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display:block;">' +
              '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>' +
              '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>' +
              '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>' +
              '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>' +
              '<path fill="none" d="M0 0h48v48H0z"></path>' +
            '</svg>' +
          '</div>' +
          '<span class="gsi-material-button-contents">' + (disabled ? 'Connecting to Google...' : 'Sign in with Google') + '</span>' +
        '</div>' +
      '</button>'
    );
  }

  function openSimpleConfirm(opts) {
    var UI = global.LoamUI;
    var o = opts || {};
    var html =
      '<div class="stack-md">' +
        '<p class="body-muted">' + UI.esc(o.description || 'Confirm this Gmail operation?') + '</p>' +
        (o.previewHtml || '') +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({
            label: o.confirmLabel || 'Confirm',
            variant: o.variant || 'chartreuse',
            iconName: o.iconName || 'check',
            attrs: 'id="gmail-confirm-btn"'
          }) +
        '</div>' +
      '</div>';

    var panel = UI.openModal(html, { title: o.title || 'Confirm Gmail Action' });
    if (!panel) return;
    var btn = panel.querySelector('#gmail-confirm-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        UI.closeModal();
        if (typeof o.onConfirm === 'function') o.onConfirm();
      });
    }
  }

  function triggerAttachmentDownload(messageId, att) {
    var UI = global.LoamUI;
    var gmail = getBridge();
    if (!gmail || !gmail.isConnected()) return;

    UI.toast('Downloading ' + att.filename + '...', 'paper');
    gmail.fetchAttachmentBlob(messageId, att, false).then(function (res) {
      var blobUrl = URL.createObjectURL(res.blob);
      var a = document.createElement('a');
      a.href = blobUrl;
      a.download = att.filename || 'attachment.bin';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 2500);
    }).catch(function (err) {
      UI.toast(err.message, 'terracotta');
    });
  }

  function openAttachmentPreview(messageId, att) {
    var UI = global.LoamUI;
    var gmail = getBridge();
    if (!gmail || !gmail.isConnected()) return;

    gmail.fetchAttachmentBlob(messageId, att, true).then(function (res) {
      var mime = String(res.contentType || att.mimeType || '').split(';')[0].trim().toLowerCase();
      var isText = mime === 'text/plain' || mime === 'text/csv' || mime === 'application/json';

      if (isText) {
        res.blob.text().then(function (txt) {
          var bodyHtml =
            '<div class="stack-md">' +
              '<div class="mail-att-preview-box"><pre class="mail-att-preview-text">' + UI.esc(txt.slice(0, 60000)) + '</pre></div>' +
              '<div class="row-between">' +
                '<span class="body-sm mono">' + UI.esc(mime) + ' · ' + formatBytes(att.size) + '</span>' +
                '<div class="row-center" style="gap:8px;">' +
                  '<button type="button" class="pill-btn" data-att-modal-dl>Download</button>' +
                  '<button type="button" class="pill-btn" data-close-modal>Close</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          var panel = UI.openModal(bodyHtml, { title: att.filename, wide: true });
          if (panel) {
            var dl = panel.querySelector('[data-att-modal-dl]');
            if (dl) dl.addEventListener('click', function () { triggerAttachmentDownload(messageId, att); });
          }
        });
        return;
      }

      var blobUrl = URL.createObjectURL(res.blob);
      var mediaHtml = mime === 'application/pdf'
        ? '<iframe class="mail-att-preview-pdf" src="' + UI.esc(blobUrl) + '" title="' + UI.esc(att.filename) + '"></iframe>'
        : '<img class="mail-att-preview-img" src="' + UI.esc(blobUrl) + '" alt="' + UI.esc(att.filename) + '" />';

      var html =
        '<div class="stack-md">' +
          '<div class="mail-att-preview-box">' + mediaHtml + '</div>' +
          '<div class="row-between">' +
            '<span class="body-sm mono">' + UI.esc(mime) + ' · ' + formatBytes(att.size) + '</span>' +
            '<div class="row-center" style="gap:8px;">' +
              '<button type="button" class="pill-btn" data-att-modal-dl>Download</button>' +
              '<button type="button" class="pill-btn" data-close-modal>Close</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      var panel = UI.openModal(html, { title: att.filename, wide: true });
      if (panel) {
        var dlBtn = panel.querySelector('[data-att-modal-dl]');
        if (dlBtn) dlBtn.addEventListener('click', function () { triggerAttachmentDownload(messageId, att); });
        setTimeout(function () {
          if (!document.body.contains(panel)) URL.revokeObjectURL(blobUrl);
        }, 60000);
      }
    }).catch(function (err) {
      UI.toast(err.message, 'terracotta');
    });
  }

  function openComposeModal(container, defaults) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var gmail = getBridge();
    if (!gmail || !gmail.isConnected()) return;

    var d = defaults || {};
    var mode = d.mode || (d.threadId ? 'reply' : 'compose');
    var modalTitle =
      mode === 'forward'
        ? 'Forward Email via Gmail Backend'
        : mode === 'replyAll'
          ? 'Reply All via Gmail Backend'
          : mode === 'reply'
            ? 'Reply via Gmail Backend'
            : 'Compose Email';
    var ctaLabel =
      mode === 'forward'
        ? 'Review & Forward'
        : mode === 'replyAll'
          ? 'Review & Send Reply All'
          : mode === 'reply'
            ? 'Review & Send Reply'
            : 'Review & Send';

    var uploadedFiles = [];
    var forwardable = Array.isArray(d.forwardableAttachments) ? d.forwardableAttachments.slice() : [];
    var forwardSelected = {};
    forwardable.forEach(function (att) {
      forwardSelected[att.attachmentId] = true;
    });

    var fwdCheckHtml = forwardable.length
      ? '<div class="stack-xs">' +
          '<span class="caps-label">Forward Original Attachments (' + forwardable.length + ')</span>' +
          '<div class="mail-compose-file-row">' +
            forwardable.map(function (att) {
              return (
                '<label class="mail-att-chip" style="cursor:pointer;">' +
                  '<input type="checkbox" checked data-fwd-att-id="' + UI.esc(att.attachmentId) + '" />' +
                  '<span>' + UI.esc(att.filename) + ' (' + formatBytes(att.size) + ')</span>' +
                '</label>'
              );
            }).join('') +
          '</div>' +
        '</div>'
      : '';

    var html =
      '<form id="gmail-compose-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="gm-to" class="caps-label">Recipient (To)</label>' +
          '<input id="gm-to" class="pill-input" type="text" required placeholder="client@comunelloqatar.com" value="' + UI.esc(d.to || '') + '" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="gm-cc" class="caps-label">Cc (Optional, comma-separated)</label>' +
          '<input id="gm-cc" class="pill-input" type="text" placeholder="service@comunelloqatar.com" value="' + UI.esc(d.cc || '') + '" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="gm-subject" class="caps-label">Subject</label>' +
          '<input id="gm-subject" class="pill-input" type="text" required placeholder="Comunello Qatar — Gate Automation & AMC Update" value="' + UI.esc(d.subject || '') + '" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="gm-body" class="caps-label">Message</label>' +
          '<textarea id="gm-body" class="pill-input" rows="8" required style="height:auto;padding:12px 14px;border-radius:16px;resize:vertical;font-family:var(--font-sans);" placeholder="Write your message...">' + UI.esc(d.body || '') + '</textarea>' +
        '</div>' +
        fwdCheckHtml +
        '<div class="stack-xs">' +
          '<div class="row-between" style="align-items:center;">' +
            '<span class="caps-label">Add Attachments (Max 7 MB total)</span>' +
            '<label class="pill-btn pill-btn--sm" style="cursor:pointer;">' +
              UI.icon('plus', 13) +
              '<span>Attach Files</span>' +
              '<input id="gm-files" type="file" multiple style="display:none;" />' +
            '</label>' +
          '</div>' +
          '<div id="gm-uploaded-list" class="mail-compose-file-row"></div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: ctaLabel, variant: 'chartreuse', iconName: 'mail', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: modalTitle, wide: true });
    if (!panel) return;

    var form = panel.querySelector('#gmail-compose-form');
    var fileInput = panel.querySelector('#gm-files');
    var uploadedListEl = panel.querySelector('#gm-uploaded-list');
    if (!form) return;

    function renderUploadedList() {
      if (!uploadedListEl) return;
      if (!uploadedFiles.length) {
        uploadedListEl.innerHTML = '<span class="body-sm" style="opacity:0.75;">No new files attached.</span>';
        return;
      }
      uploadedListEl.innerHTML = uploadedFiles.map(function (f, idx) {
        return (
          '<span class="mail-att-chip">' +
            '<span>' + UI.esc(f.filename) + ' (' + formatBytes(f.size) + ')</span>' +
            '<button type="button" class="pill-btn pill-btn--sm" data-rm-file="' + idx + '" style="height:20px;padding:0 6px;font-size:10px;">×</button>' +
          '</span>'
        );
      }).join('');
      uploadedListEl.querySelectorAll('[data-rm-file]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-rm-file'));
          uploadedFiles.splice(i, 1);
          renderUploadedList();
        });
      });
    }

    renderUploadedList();

    panel.querySelectorAll('[data-fwd-att-id]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        forwardSelected[cb.getAttribute('data-fwd-att-id')] = !!cb.checked;
      });
    });

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        var files = Array.prototype.slice.call(fileInput.files || []).slice(0, 8);
        Promise.all(files.map(readFileAsBase64)).then(function (items) {
          var total = uploadedFiles.reduce(function (sum, f) { return sum + (f.size || 0); }, 0);
          items.forEach(function (item) {
            if (uploadedFiles.length < 8 && total + item.size <= 7 * 1024 * 1024) {
              uploadedFiles.push(item);
              total += item.size;
            } else {
              UI.toast('Skipped ' + item.filename + ' (exceeds 7 MB attachment limit)', 'terracotta');
            }
          });
          fileInput.value = '';
          renderUploadedList();
        }).catch(function (err) {
          UI.toast(err.message, 'terracotta');
        });
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var to = form.querySelector('#gm-to').value.trim();
      var cc = form.querySelector('#gm-cc').value.trim();
      var subject = form.querySelector('#gm-subject').value.trim();
      var body = form.querySelector('#gm-body').value;
      if (!to || !subject || !body.trim()) return;

      var chosenForwardItems = forwardable
        .filter(function (att) { return !!forwardSelected[att.attachmentId]; })
        .map(function (att) {
          return {
            attachmentId: att.attachmentId,
            filename: att.filename,
            mimeType: att.mimeType
          };
        });

      var totalAttCount = uploadedFiles.length + chosenForwardItems.length;

      openSimpleConfirm({
        title: mode === 'forward' ? 'Confirm Forwarded Email' : 'Confirm Outbound Gmail Message',
        description: 'Send this email through your connected Google account via /api/gmail/send?',
        confirmLabel: mode === 'forward' ? 'Confirm & Forward' : 'Confirm & Send',
        variant: 'chartreuse',
        iconName: 'mail',
        previewHtml:
          '<div class="card-soil stack-xs" style="border:1px solid var(--hairline);">' +
            '<div class="row-between"><span class="caps-label">To</span><span class="mono body-sm">' + UI.esc(to) + '</span></div>' +
            (cc ? '<div class="row-between"><span class="caps-label">Cc</span><span class="mono body-sm">' + UI.esc(cc) + '</span></div>' : '') +
            '<div class="row-between"><span class="caps-label">Subject</span><span class="body-sm" style="font-weight:700;">' + UI.esc(subject) + '</span></div>' +
            (totalAttCount ? '<div class="row-between"><span class="caps-label">Attachments</span><span class="chip chip--chartreuse">' + totalAttCount + ' file(s)</span></div>' : '') +
            '<div class="body-sm" style="margin-top:6px;white-space:pre-wrap;max-height:110px;overflow-y:auto;">' + UI.esc(body.slice(0, 320)) + (body.length > 320 ? '...' : '') + '</div>' +
          '</div>',
        onConfirm: function () {
          var payload = {
            to: to,
            cc: cc || undefined,
            subject: subject,
            body: body,
            threadId: d.threadId || undefined,
            inReplyTo: d.inReplyTo || undefined,
            references: d.references || undefined,
            attachments: uploadedFiles.length
              ? uploadedFiles.map(function (f) {
                  return {
                    filename: f.filename,
                    mimeType: f.mimeType,
                    contentBase64: f.contentBase64
                  };
                })
              : undefined,
            forwardAttachments: (d.sourceMessageId && chosenForwardItems.length)
              ? {
                  sourceMessageId: d.sourceMessageId,
                  items: chosenForwardItems
                }
              : undefined
          };

          gmail.sendMessage(payload).then(function (sent) {
            Store.recordAudit({
              category: 'settings',
              action: mode === 'forward' ? 'gmail.message.forward' : 'gmail.message.send',
              resource: 'gmail:' + (sent && sent.id ? sent.id : 'sent'),
              summary: (mode === 'forward' ? 'Forwarded' : 'Sent') + ' Gmail message "' + subject + '" to ' + to + (totalAttCount ? ' with ' + totalAttCount + ' attachment(s).' : '.'),
              diff: { before: null, after: { to: to, cc: cc || null, subject: subject, attachments: totalAttCount } }
            });
            UI.toast((mode === 'forward' ? 'Forwarded' : 'Sent') + ' email to ' + to, 'chartreuse');
            loadMailbox(container, true);
          }).catch(function (err) {
            mailState.lastError = err.message;
            renderMail(container);
            UI.toast(err.message, 'terracotta');
          });
        }
      });
    });
  }

  function loadMessageDetail(container, id) {
    var gmail = getBridge();
    if (!gmail || !gmail.isConnected() || !id) return;
    mailState.selectedId = id;
    mailState.loadingDetail = true;
    mailState.selectedDetail = null;
    renderMail(container);

    gmail.getMessage(id).then(function (detail) {
      if (mailState.selectedId !== id) return;
      mailState.selectedDetail = detail;
      mailState.loadingDetail = false;
      renderMail(container);
    }).catch(function (err) {
      mailState.loadingDetail = false;
      mailState.lastError = err.message;
      renderMail(container);
    });
  }

  function loadMailbox(container, keepSelection) {
    var gmail = getBridge();
    if (!gmail || !gmail.isConnected()) {
      renderMail(container);
      return;
    }

    mailState.loadingList = true;
    mailState.lastError = '';
    if (!keepSelection) {
      mailState.selectedDetail = null;
    }
    renderMail(container);

    Promise.all([
      gmail.getProfile(),
      gmail.listLabels(),
      gmail.listMessages({
        labelId: mailState.activeLabel,
        q: mailState.searchQuery,
        maxResults: 15,
        pageToken: mailState.pageToken || undefined
      })
    ]).then(function (results) {
      mailState.profile = results[0];
      mailState.labels = (results[1] && results[1].labels) || [];
      var msgPayload = results[2] || {};
      mailState.rawMessages = msgPayload.messages || [];
      mailState.messages = applyMessagePrioritySort(mailState.rawMessages);
      mailState.nextPageToken = msgPayload.nextPageToken || null;
      mailState.loadingList = false;

      if (mailState.messages.length > 0) {
        var stillPresent = mailState.messages.some(function (m) { return m.id === mailState.selectedId; });
        var targetId = stillPresent ? mailState.selectedId : mailState.messages[0].id;
        loadMessageDetail(container, targetId);
      } else {
        mailState.selectedId = null;
        mailState.selectedDetail = null;
        renderMail(container);
      }
    }).catch(function (err) {
      mailState.loadingList = false;
      mailState.lastError = err.message || 'Unable to reach Gmail API backend.';
      renderMail(container);
    });
  }

  function renderMail(container) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var gmail = getBridge();
    var connected = gmail && gmail.isConnected();
    var user = gmail ? gmail.getUser() : null;
    var myEmail = (mailState.profile && mailState.profile.emailAddress) || (user && user.email) || '';
    var activeError = mailState.lastError || (gmail && gmail.getLastError()) || '';

    if (mailState.backendHealthy === null && gmail) {
      gmail.checkHealth().then(function (h) {
        mailState.backendHealthy = !!(h && h.ok);
        if (container.isConnected) renderMail(container);
      }).catch(function () {
        mailState.backendHealthy = false;
      });
    }

    /* Unauthenticated / Needs Google Sign-In */
    if (!connected) {
      container.innerHTML =
        '<div class="view-stack">' +
          '<section class="surface surface-moss">' +
            '<div class="row-between" style="align-items:flex-end;">' +
              '<div class="stack-sm">' +
                '<h1 class="display-h1">Comunello Qatar Mail Dashboard</h1>' +
                '<p class="body-muted measure">Connect your Google account to read, triage, search, download attachments, reply, forward, and send correspondence through the live Express Gmail API backend.</p>' +
              '</div>' +
              '<span class="chip ' + (mailState.backendHealthy === false ? 'chip--terracotta' : 'chip--chartreuse') + '">' +
                (mailState.backendHealthy === false ? 'Backend Offline' : 'Backend /api/gmail Ready') +
              '</span>' +
            '</div>' +
          '</section>' +

          '<section class="surface surface-paper">' +
            '<div class="mail-auth-card">' +
              '<div class="stack-md">' +
                '<div class="stack-xs">' +
                  '<span class="caps-label" style="color:var(--oxblood);">Live Google Workspace Connection</span>' +
                  '<h2 class="title-lg">Authorize Gmail Backend Access</h2>' +
                  '<p class="body-muted">Sign in with your Google account to grant permission for reading emails, opening attachments, replying, forwarding, and sending via <span class="mono">/api/gmail/*</span>. Your access token stays strictly in memory and clears immediately on sign-out.</p>' +
                '</div>' +
                (activeError
                  ? '<div class="mail-error-banner" role="alert">' +
                      UI.icon('alert', 18) +
                      '<div><strong>Connection Notice:</strong> ' + UI.esc(activeError) + '</div>' +
                    '</div>'
                  : '') +
                '<div class="row-center" style="gap:14px;">' +
                  renderGoogleSignInButton(mailState.signingIn) +
                '</div>' +
              '</div>' +

              '<div class="card-soil stack-sm" style="border:1px solid var(--border-subtle);">' +
                '<span class="caps-label">Verified Backend Safeguards</span>' +
                '<div class="row-between"><span class="body-sm">Client-side Firebase Auth + in-memory token</span><span class="chip chip--chartreuse">Active</span></div>' +
                '<div class="row-between"><span class="body-sm">Server Bearer proxy (/api/gmail/*)</span><span class="chip chip--chartreuse">Validated</span></div>' +
                '<div class="row-between"><span class="body-sm">Explicit confirmation on send &amp; delete</span><span class="chip chip--chartreuse">Enforced</span></div>' +
                '<div class="row-between"><span class="body-sm">Sandboxed reader &amp; safe attachment downloads</span><span class="chip chip--chartreuse">Enabled</span></div>' +
              '</div>' +
            '</div>' +
          '</section>' +
        '</div>';

      var signBtn = container.querySelector('[data-gmail-signin]');
      if (signBtn && gmail) {
        signBtn.addEventListener('click', function () {
          mailState.signingIn = true;
          mailState.lastError = '';
          gmail.clearError();
          renderMail(container);
          gmail.signIn().then(function () {
            mailState.signingIn = false;
            UI.toast('Connected Gmail backend for ' + (gmail.getUser() && gmail.getUser().email), 'chartreuse');
            loadMailbox(container, false);
          }).catch(function (err) {
            mailState.signingIn = false;
            mailState.lastError = err.message;
            renderMail(container);
          });
        });
      }
      return;
    }

    /* Authenticated Live Mailbox View */
    var inboxLbl = mailState.labels.find(function (l) { return l.id === 'INBOX'; });
    var starredLbl = mailState.labels.find(function (l) { return l.id === 'STARRED'; });
    var sentLbl = mailState.labels.find(function (l) { return l.id === 'SENT'; });

    var userLabels = mailState.labels.filter(function (l) { return l.type === 'user'; });
    var detail = mailState.selectedDetail;
    var unreadInView = mailState.messages.filter(function (m) { return m.unread; }).length;
    var showReplyAll = detail && extractEmailListExcluding((detail.to || '') + ',' + (detail.cc || ''), myEmail).length > 1;
    var showFormatted = detail && detail.hasHtml && mailState.viewMode !== 'plain';

    var folderButtonsHtml = SYSTEM_FOLDERS.map(function (f) {
      var lblObj = mailState.labels.find(function (l) { return l.id === f.id; });
      var countVal = lblObj && (lblObj.messagesUnread || lblObj.messagesTotal);
      return (
        '<button type="button" class="mail-folder-btn' + (mailState.activeLabel === f.id ? ' is-active' : '') + '" data-mail-folder="' + UI.esc(f.id) + '">' +
          '<span>' + UI.esc(f.label) + '</span>' +
          (countVal ? '<span class="mail-folder-count">' + countVal + '</span>' : '') +
        '</button>'
      );
    }).join('') +
    (userLabels.length
      ? '<div class="caps-label" style="margin:10px 0 4px 4px;font-size:10px;">Labels</div>' +
        userLabels.map(function (l) {
          return (
            '<button type="button" class="mail-folder-btn' + (mailState.activeLabel === l.id ? ' is-active' : '') + '" data-mail-folder="' + UI.esc(l.id) + '">' +
              '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + UI.esc(l.name) + '</span>' +
              (l.messagesUnread ? '<span class="mail-folder-count">' + l.messagesUnread + '</span>' : '') +
            '</button>'
          );
        }).join('')
      : '');

    var listHtml = mailState.loadingList
      ? UI.renderSkeletonRows(6)
      : mailState.messages.length
        ? mailState.messages.map(function (m) {
            var isSel = mailState.selectedId === m.id;
            var pInfo = getMessagePriority(m);
            var pBadge = pInfo.rank > 1
              ? '<span class="chip ' + UI.esc(pInfo.chipClass) + '" style="padding:1px 7px;font-size:10px;height:19px;">' + UI.esc(pInfo.label) + '</span>'
              : '';
            return (
              '<button type="button" class="mail-row' + (isSel ? ' is-selected' : '') + (m.unread ? ' is-unread' : '') + '" data-mail-open="' + UI.esc(m.id) + '">' +
                '<div class="mail-row__top">' +
                  '<span class="mail-row__sender">' + UI.esc(extractSenderName(m.from)) + '</span>' +
                  '<div class="row-center" style="gap:6px;flex-wrap:nowrap;">' +
                    pBadge +
                    (m.starred ? '<span class="chip chip--chartreuse" style="padding:1px 6px;font-size:10px;">★</span>' : '') +
                    (m.unread ? '<span class="mail-row__unread-dot" aria-label="Unread"></span>' : '') +
                    '<span class="body-sm mono" style="font-size:10.5px;">' + UI.esc(formatShortDate(m.date).split(' · ')[0]) + '</span>' +
                  '</div>' +
                '</div>' +
                '<div class="mail-row__subject">' + UI.esc(m.subject) + '</div>' +
                '<div class="mail-row__snippet">' + UI.esc(m.snippet) + '</div>' +
              '</button>'
            );
          }).join('')
        : '<div class="empty-state"><div class="title-md">No messages in ' + UI.esc(mailState.activeLabel) + '</div><p class="body-sm">Try another Gmail folder or clear your search filter.</p></div>';

    var attachmentsSectionHtml = (detail && detail.attachments && detail.attachments.length)
      ? '<div class="stack-xs">' +
          '<span class="caps-label">Attachments (' + detail.attachments.length + ')</span>' +
          '<div class="mail-attachments-grid">' +
            detail.attachments.map(function (att, idx) {
              var previewBtn = isPreviewableMime(att.mimeType)
                ? '<button type="button" class="pill-btn pill-btn--sm" data-att-preview="' + idx + '" title="Preview">' + UI.icon('eye', 12) + '<span>View</span></button>'
                : '';
              return (
                '<div class="mail-att-card">' +
                  '<div class="mail-att-meta">' +
                    '<span class="mail-att-name" title="' + UI.esc(att.filename) + '">' + UI.esc(att.filename) + '</span>' +
                    '<span class="body-sm mono" style="font-size:11px;">' + UI.esc(att.mimeType.split('/')[1] || att.mimeType) + ' · ' + formatBytes(att.size) + '</span>' +
                  '</div>' +
                  '<div class="mail-att-actions">' +
                    previewBtn +
                    '<button type="button" class="pill-btn pill-btn--sm" data-att-download="' + idx + '" title="Download attachment">' + UI.icon('download', 12) + '</button>' +
                  '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>'
      : '';

    var readerHtml = mailState.loadingDetail
      ? UI.renderSkeletonRows(5)
      : detail
        ? '<div class="mail-reader-head">' +
            '<div class="row-between" style="align-items:flex-start;gap:12px;">' +
              '<h2 class="title-lg" style="word-break:break-word;">' + UI.esc(detail.subject) + '</h2>' +
              '<div class="row-center" style="gap:6px;flex-shrink:0;">' +
                '<button type="button" class="pill-btn pill-btn--sm is-active" data-mail-ai-quote title="Prepare QAR Quote or Invoice with Gemini AI">' + UI.icon('spark', 12) + '<span>AI Quote</span></button>' +
                '<button type="button" class="pill-btn pill-btn--sm" data-mail-reply>' + UI.icon('mail', 12) + '<span>Reply</span></button>' +
                (showReplyAll ? '<button type="button" class="pill-btn pill-btn--sm" data-mail-reply-all>Reply All</button>' : '') +
                '<button type="button" class="pill-btn pill-btn--sm" data-mail-forward>' + UI.icon('arrow', 12) + '<span>Forward</span></button>' +
                '<button type="button" class="pill-btn pill-btn--sm" data-mail-toggle-star>' + (detail.starred ? 'Unstar' : 'Star') + '</button>' +
                '<button type="button" class="pill-btn pill-btn--sm" data-mail-toggle-read>' + (detail.unread ? 'Mark Read' : 'Mark Unread') + '</button>' +
                (detail.labelIds.indexOf('INBOX') !== -1
                  ? '<button type="button" class="pill-btn pill-btn--sm" data-mail-archive>Archive</button>'
                  : '') +
                (detail.labelIds.indexOf('TRASH') === -1
                  ? '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-mail-trash>Trash</button>'
                  : '') +
              '</div>' +
            '</div>' +
            '<div class="row-between" style="align-items:flex-start;">' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<span class="body-sm"><strong>From:</strong> ' + UI.esc(detail.from) + '</span>' +
                (detail.replyTo ? '<span class="body-sm"><strong>Reply-To:</strong> ' + UI.esc(detail.replyTo) + '</span>' : '') +
                (detail.to ? '<span class="body-sm"><strong>To:</strong> ' + UI.esc(detail.to) + '</span>' : '') +
                (detail.cc ? '<span class="body-sm"><strong>Cc:</strong> ' + UI.esc(detail.cc) + '</span>' : '') +
              '</div>' +
              '<div class="stack-xs" style="align-items:flex-end;gap:6px;">' +
                '<span class="body-sm mono">' + UI.esc(formatShortDate(detail.date)) + '</span>' +
                (detail.hasHtml
                  ? '<div class="row-center" style="gap:4px;">' +
                      '<button type="button" class="pill-btn pill-btn--sm' + (showFormatted ? ' is-active' : '') + '" data-mail-mode="formatted">Formatted</button>' +
                      '<button type="button" class="pill-btn pill-btn--sm' + (!showFormatted ? ' is-active' : '') + '" data-mail-mode="plain">Plain Text</button>' +
                    '</div>'
                  : '') +
              '</div>' +
            '</div>' +
            '<div class="row-center" style="gap:6px;">' +
              (function () {
                var dp = getMessagePriority(detail);
                return dp.rank > 1
                  ? '<span class="chip ' + UI.esc(dp.chipClass) + '">' + UI.esc(dp.label) + ' · ' + dp.slaHours + 'h SLA</span>'
                  : '';
              })() +
              (detail.labelIds || []).slice(0, 6).map(function (lb) {
                return '<span class="chip">' + UI.esc(lb) + '</span>';
              }).join('') +
            '</div>' +
          '</div>' +
          (showFormatted
            ? '<iframe id="mail-safe-frame" class="mail-html-frame" sandbox="" referrerpolicy="no-referrer" title="Email Message Content"></iframe>'
            : '<div class="mail-body-box">' + UI.esc(detail.bodyText || detail.snippet || '(Empty message body)') + '</div>') +
          attachmentsSectionHtml +
          ((detail.links && detail.links.length)
            ? '<div class="stack-xs">' +
                '<span class="caps-label">Verified External Links (' + detail.links.length + ')</span>' +
                '<div class="row-center" style="gap:8px;">' +
                  detail.links.slice(0, 5).map(function (href) {
                    return '<a class="pill-btn pill-btn--sm mono" href="' + UI.esc(href) + '" target="_blank" rel="noopener noreferrer" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;">' + UI.esc(href.replace(/^https?:\/\//, '').slice(0, 40)) + '</a>';
                  }).join('') +
                '</div>' +
              '</div>'
            : '')
        : '<div class="empty-state"><div class="title-md">Select a message to inspect</div><p class="body-sm">Choose an email from the list on the left or compose a new message.</p></div>';

    container.innerHTML =
      '<div class="view-stack">' +
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Comunello Qatar Mail Dashboard</h1>' +
              '<p class="body-muted measure">Connected via <span class="mono">/api/gmail/*</span> backend for <strong style="color:var(--chartreuse);">' + UI.esc(myEmail) + '</strong>.</p>' +
            '</div>' +
            '<div class="row-center" style="gap:10px;">' +
              UI.splitCta({ label: 'Compose Email', variant: 'chartreuse', iconName: 'mail', attrs: 'data-mail-compose' }) +
              '<button type="button" class="pill-btn" data-mail-refresh>' + UI.icon('refresh', 14) + '<span>Sync</span></button>' +
              '<button type="button" class="pill-btn pill-btn--danger" data-mail-disconnect>' + UI.icon('logOut', 14) + '<span>Disconnect</span></button>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="grid-4" aria-label="Mailbox overview metrics">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Mailbox Total</span>' +
            '<span class="metric-value">' + UI.formatCompact((mailState.profile && mailState.profile.messagesTotal) || 0) + '</span>' +
            '<span class="body-sm">' + UI.formatCompact((mailState.profile && mailState.profile.threadsTotal) || 0) + ' conversation threads</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Inbox Unread</span>' +
            '<span class="metric-value">' + ((inboxLbl && inboxLbl.messagesUnread) || unreadInView) + '</span>' +
            '<span class="body-sm">' + ((inboxLbl && inboxLbl.messagesTotal) || 0) + ' total inbox messages</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Starred</span>' +
            '<span class="metric-value">' + ((starredLbl && starredLbl.messagesTotal) || 0) + '</span>' +
            '<span class="body-sm">Priority service &amp; AMC threads</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Sent Messages</span>' +
            '<span class="metric-value">' + ((sentLbl && sentLbl.messagesTotal) || 0) + '</span>' +
            '<span class="body-sm">Folder: ' + UI.esc(mailState.activeLabel) + '</span>' +
          '</div>' +
        '</section>' +

        (activeError
          ? '<div class="surface surface-paper"><div class="mail-error-banner" role="alert">' + UI.icon('alert', 18) + '<div><strong>Gmail Backend Error:</strong> ' + UI.esc(activeError) + '</div></div></div>'
          : '') +

        '<section class="surface surface-paper stack-md">' +
          '<div class="toolbar-row">' +
            '<form id="mail-search-form" class="toolbar-filters" style="flex:1 1 auto;">' +
              '<div class="search-box" style="max-width:360px;">' +
                '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
                '<input id="mail-search-input" class="pill-input" type="search" placeholder="Search Gmail (e.g. AMC, Lusail, from:, is:unread)..." value="' + UI.esc(mailState.searchQuery) + '" />' +
              '</div>' +
              '<button type="submit" class="pill-btn pill-btn--sm">Search</button>' +
              (mailState.searchQuery ? '<button type="button" class="pill-btn pill-btn--sm" data-mail-clear-q>Clear</button>' : '') +
            '</form>' +
            '<div class="row-center" style="gap:6px;">' +
              '<button type="button" class="pill-btn pill-btn--sm' + (mailState.priorityFirst ? ' is-active' : '') + '" data-mail-toggle-priority title="Sort .gov and .qa messages first">' +
                UI.icon('spark', 12) +
                '<span>.qa / .gov First</span>' +
              '</button>' +
              QUICK_FILTERS.map(function (qf) {
                return '<button type="button" class="pill-btn pill-btn--sm' + (mailState.searchQuery === qf.q ? ' is-active' : '') + '" data-mail-quick="' + UI.esc(qf.q) + '">' + UI.esc(qf.label) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<div class="mail-workbench">' +
            '<div class="mail-folders">' + folderButtonsHtml + '</div>' +
            '<div class="mail-list-col">' +
              '<div class="mail-list-scroll">' + listHtml + '</div>' +
              ((mailState.pageHistory.length || mailState.nextPageToken)
                ? '<div class="row-between" style="padding-top:6px;">' +
                    '<button type="button" class="pill-btn pill-btn--sm" data-mail-prev-page' + (!mailState.pageHistory.length ? ' disabled' : '') + '>Prev Page</button>' +
                    '<button type="button" class="pill-btn pill-btn--sm" data-mail-next-page' + (!mailState.nextPageToken ? ' disabled' : '') + '>Next Page</button>' +
                  '</div>'
                : '') +
            '</div>' +
            '<div class="mail-reader-col">' + readerHtml + '</div>' +
          '</div>' +
        '</section>' +
      '</div>';

    /* Populate sandboxed HTML reader frame safely via srcdoc property */
    if (showFormatted && detail) {
      var safeFrame = container.querySelector('#mail-safe-frame');
      if (safeFrame) {
        safeFrame.srcdoc = buildSandboxedSrcDoc(detail.safeHtml);
      }
    }

    /* Bindings */
    var composeBtn = container.querySelector('[data-mail-compose]');
    if (composeBtn) composeBtn.addEventListener('click', function () { openComposeModal(container, { mode: 'compose' }); });

    var refreshBtn = container.querySelector('[data-mail-refresh]');
    if (refreshBtn) refreshBtn.addEventListener('click', function () { loadMailbox(container, true); });

    var discBtn = container.querySelector('[data-mail-disconnect]');
    if (discBtn) {
      discBtn.addEventListener('click', function () {
        openSimpleConfirm({
          title: 'Disconnect Google Mailbox',
          description: 'Sign out of ' + (myEmail || 'Gmail') + ' and clear the in-memory OAuth access token?',
          confirmLabel: 'Disconnect',
          variant: 'terracotta',
          iconName: 'logOut',
          onConfirm: function () {
            gmail.signOut().then(function () {
              mailState.profile = null;
              mailState.labels = [];
              mailState.messages = [];
              mailState.selectedDetail = null;
              mailState.selectedId = null;
              renderMail(container);
              UI.toast('Disconnected Google mailbox & cleared token', 'paper');
            });
          }
        });
      });
    }

    container.querySelectorAll('[data-mail-folder]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        mailState.activeLabel = btn.getAttribute('data-mail-folder');
        mailState.pageToken = '';
        mailState.pageHistory = [];
        loadMailbox(container, false);
      });
    });

    var searchForm = container.querySelector('#mail-search-form');
    if (searchForm) {
      searchForm.addEventListener('submit', function (e) {
        e.preventDefault();
        mailState.searchQuery = (container.querySelector('#mail-search-input').value || '').trim();
        mailState.pageToken = '';
        mailState.pageHistory = [];
        loadMailbox(container, false);
      });
    }

    var clearQ = container.querySelector('[data-mail-clear-q]');
    if (clearQ) {
      clearQ.addEventListener('click', function () {
        mailState.searchQuery = '';
        mailState.pageToken = '';
        mailState.pageHistory = [];
        loadMailbox(container, false);
      });
    }

    var prioToggleBtn = container.querySelector('[data-mail-toggle-priority]');
    if (prioToggleBtn) {
      prioToggleBtn.addEventListener('click', function () {
        mailState.priorityFirst = !mailState.priorityFirst;
        mailState.messages = applyMessagePrioritySort(mailState.rawMessages.length ? mailState.rawMessages : mailState.messages);
        renderMail(container);
        UI.toast(mailState.priorityFirst ? '.qa and .gov senders sorted first' : 'Restored chronological Gmail ordering', 'chartreuse');
      });
    }

    container.querySelectorAll('[data-mail-quick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        mailState.searchQuery = btn.getAttribute('data-mail-quick') || '';
        mailState.pageToken = '';
        mailState.pageHistory = [];
        loadMailbox(container, false);
      });
    });

    container.querySelectorAll('[data-mail-open]').forEach(function (row) {
      row.addEventListener('click', function () {
        loadMessageDetail(container, row.getAttribute('data-mail-open'));
      });
    });

    var prevPageBtn = container.querySelector('[data-mail-prev-page]');
    if (prevPageBtn) {
      prevPageBtn.addEventListener('click', function () {
        var prev = mailState.pageHistory.pop() || '';
        mailState.pageToken = prev;
        loadMailbox(container, false);
      });
    }

    var nextPageBtn = container.querySelector('[data-mail-next-page]');
    if (nextPageBtn && mailState.nextPageToken) {
      nextPageBtn.addEventListener('click', function () {
        mailState.pageHistory.push(mailState.pageToken || '');
        mailState.pageToken = mailState.nextPageToken;
        loadMailbox(container, false);
      });
    }

    /* Message Reader Actions — Content Mode, Attachment Preview/Download, Reply, Reply All, Forward & Mutations */
    if (detail) {
      container.querySelectorAll('[data-mail-mode]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          mailState.viewMode = btn.getAttribute('data-mail-mode') === 'plain' ? 'plain' : 'formatted';
          renderMail(container);
        });
      });

      container.querySelectorAll('[data-att-download]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-att-download'));
          var att = detail.attachments && detail.attachments[idx];
          if (att) triggerAttachmentDownload(detail.id, att);
        });
      });

      container.querySelectorAll('[data-att-preview]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-att-preview'));
          var att = detail.attachments && detail.attachments[idx];
          if (att) openAttachmentPreview(detail.id, att);
        });
      });

      var aiQuoteBtn = container.querySelector('[data-mail-ai-quote]');
      if (aiQuoteBtn) {
        aiQuoteBtn.addEventListener('click', function () {
          if (global.LoamApp && typeof global.LoamApp.openGeminiQuoteFromMail === 'function') {
            global.LoamApp.openGeminiQuoteFromMail({
              docType: 'quote',
              customerName: extractSenderName(detail.from),
              customerEmail: extractEmailAddress(detail.replyTo || detail.from),
              promptText: 'Subject: ' + (detail.subject || '') + '\n\n' + String(detail.bodyText || detail.snippet || '').slice(0, 3500)
            });
          }
        });
      }

      var replyBtn = container.querySelector('[data-mail-reply]');
      if (replyBtn) {
        replyBtn.addEventListener('click', function () {
          var sub = detail.subject.toLowerCase().indexOf('re:') === 0 ? detail.subject : 'Re: ' + detail.subject;
          openComposeModal(container, {
            mode: 'reply',
            to: extractEmailAddress(detail.replyTo || detail.from),
            subject: sub,
            body: buildQuotedText(detail),
            threadId: detail.threadId,
            inReplyTo: detail.messageIdHeader || '',
            references: detail.referencesHeader || ''
          });
        });
      }

      var replyAllBtn = container.querySelector('[data-mail-reply-all]');
      if (replyAllBtn) {
        replyAllBtn.addEventListener('click', function () {
          var primaryTo = extractEmailAddress(detail.replyTo || detail.from);
          var ccOthers = extractEmailListExcluding((detail.to || '') + ',' + (detail.cc || ''), myEmail)
            .filter(function (addr) { return addr.toLowerCase() !== primaryTo.toLowerCase(); });
          var sub = detail.subject.toLowerCase().indexOf('re:') === 0 ? detail.subject : 'Re: ' + detail.subject;
          openComposeModal(container, {
            mode: 'replyAll',
            to: primaryTo,
            cc: ccOthers.join(', '),
            subject: sub,
            body: buildQuotedText(detail),
            threadId: detail.threadId,
            inReplyTo: detail.messageIdHeader || '',
            references: detail.referencesHeader || ''
          });
        });
      }

      var fwdBtn = container.querySelector('[data-mail-forward]');
      if (fwdBtn) {
        fwdBtn.addEventListener('click', function () {
          var sub = detail.subject.toLowerCase().indexOf('fwd:') === 0 ? detail.subject : 'Fwd: ' + detail.subject;
          openComposeModal(container, {
            mode: 'forward',
            to: '',
            subject: sub,
            body: buildForwardText(detail),
            sourceMessageId: detail.id,
            forwardableAttachments: detail.attachments || []
          });
        });
      }

      var readBtn = container.querySelector('[data-mail-toggle-read]');
      if (readBtn) {
        readBtn.addEventListener('click', function () {
          var markingRead = detail.unread;
          openSimpleConfirm({
            title: markingRead ? 'Mark Message as Read' : 'Mark Message as Unread',
            description: (markingRead ? 'Remove UNREAD label from "' : 'Mark "') + detail.subject + '"?',
            confirmLabel: markingRead ? 'Mark Read' : 'Mark Unread',
            onConfirm: function () {
              gmail.modifyLabels(
                detail.id,
                markingRead ? [] : ['UNREAD'],
                markingRead ? ['UNREAD'] : []
              ).then(function () {
                UI.toast(markingRead ? 'Marked as read' : 'Marked as unread', 'chartreuse');
                loadMailbox(container, true);
              }).catch(function (err) {
                UI.toast(err.message, 'terracotta');
              });
            }
          });
        });
      }

      var starBtn = container.querySelector('[data-mail-toggle-star]');
      if (starBtn) {
        starBtn.addEventListener('click', function () {
          var addingStar = !detail.starred;
          openSimpleConfirm({
            title: addingStar ? 'Star Email Thread' : 'Remove Star from Email',
            description: (addingStar ? 'Add STARRED label to "' : 'Remove STARRED label from "') + detail.subject + '"?',
            confirmLabel: addingStar ? 'Add Star' : 'Remove Star',
            onConfirm: function () {
              gmail.modifyLabels(
                detail.id,
                addingStar ? ['STARRED'] : [],
                addingStar ? [] : ['STARRED']
              ).then(function () {
                UI.toast(addingStar ? 'Starred message' : 'Removed star', 'chartreuse');
                loadMailbox(container, true);
              }).catch(function (err) {
                UI.toast(err.message, 'terracotta');
              });
            }
          });
        });
      }

      var archBtn = container.querySelector('[data-mail-archive]');
      if (archBtn) {
        archBtn.addEventListener('click', function () {
          openSimpleConfirm({
            title: 'Archive Email Message',
            description: 'Remove "' + detail.subject + '" from Inbox? It will remain searchable under All Mail.',
            confirmLabel: 'Archive',
            onConfirm: function () {
              gmail.modifyLabels(detail.id, [], ['INBOX']).then(function () {
                Store.recordAudit({
                  category: 'settings',
                  action: 'gmail.message.archive',
                  resource: 'gmail:' + detail.id,
                  summary: 'Archived Gmail message "' + detail.subject + '".',
                  diff: { before: { inbox: true }, after: { inbox: false } }
                });
                UI.toast('Archived message', 'chartreuse');
                loadMailbox(container, false);
              }).catch(function (err) {
                UI.toast(err.message, 'terracotta');
              });
            }
          });
        });
      }

      var trashBtn = container.querySelector('[data-mail-trash]');
      if (trashBtn) {
        trashBtn.addEventListener('click', function () {
          openSimpleConfirm({
            title: 'Move Message to Trash',
            description: 'Move "' + detail.subject + '" from ' + extractSenderName(detail.from) + ' to Gmail Trash?',
            confirmLabel: 'Move to Trash',
            variant: 'terracotta',
            iconName: 'trash',
            onConfirm: function () {
              gmail.trashMessage(detail.id).then(function () {
                Store.recordAudit({
                  category: 'settings',
                  action: 'gmail.message.trash',
                  resource: 'gmail:' + detail.id,
                  summary: 'Moved Gmail message "' + detail.subject + '" to Trash.',
                  diff: { before: { trashed: false }, after: { trashed: true } }
                });
                UI.toast('Moved message to Trash', 'terracotta');
                loadMailbox(container, false);
              }).catch(function (err) {
                UI.toast(err.message, 'terracotta');
              });
            }
          });
        });
      }
    }
  }

  function mountMailView(container) {
    renderMail(container);
    var gmail = getBridge();
    if (gmail && gmail.isConnected() && !mailState.profile && !mailState.loadingList) {
      loadMailbox(container, false);
    }
    if (global.LoamApp && typeof global.LoamApp.consumePendingMailCompose === 'function') {
      var pendingDraft = global.LoamApp.consumePendingMailCompose();
      if (pendingDraft) {
        if (gmail && gmail.isConnected()) {
          openComposeModal(container, pendingDraft);
        } else {
          global.LoamUI.toast('Sign in with Google above to send "' + (pendingDraft.subject || 'your quote/invoice') + '" via Gmail.', 'paper');
        }
      }
    }
  }

  global.addEventListener('comunello:gmail-auth', function () {
    if (global.LoamApp && global.LoamApp.getCurrentRoute && global.LoamApp.getCurrentRoute() === 'mail') {
      var mainHost = document.getElementById('loam-main');
      if (mainHost) {
        mountMailView(mainHost);
      }
    }
  });

  global.LOAM_VIEWS.mail = mountMailView;
})(window);
