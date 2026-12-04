/* ==========================================================================
   Comunello Qatar — View 8: Quotes, Invoices & AMC Billing (QAR)
   Gemini AI Automatic Quote & Tax Invoice Generator (/api/ai/quote-invoice),
   Inventory-linked itemized editor, Quotes Ledger + Convert-to-Invoice with
   optional stock deduction, Gmail dispatch, AMC Estimator & CSV Export.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var PLAN_TIERS = [
    { id: 'Growth',     baseMonthly: 950,  includedSeats: 15, apiCap: 'Up to 15 gates', desc: 'Villa & small compound AMC: bi-annual preventive service, 24h callout.' },
    { id: 'Scale',      baseMonthly: 2800, includedSeats: 30, apiCap: 'Up to 60 gates', desc: 'Logistics yard & mid-size compound AMC: quarterly service + ANPR/GSM sync.' },
    { id: 'Enterprise', baseMonthly: 6400, includedSeats: 60, apiCap: '150+ gates',     desc: 'Tower & master-compound AMC: monthly checks, priority 4h SLA, bollards.' }
  ];

  var AI_PRESETS = [
    {
      label: 'Villa Sliding Gate + GSM',
      prompt: 'Client needs automation for a 5.5m residential sliding gate (~550kg) at a villa in Al Rayyan. Include 24V Comunello sliding motor, 6m nylon gear rack, 2 pairs of safety photocells, 4 rolling-code remotes, 4G GSM phone opener, and full supply + installation.'
    },
    {
      label: '4m Boom Barrier + ANPR',
      prompt: 'Install 1x 4m LED boom barrier and Qatar-plate ANPR camera for visitor lane entry at Lusail Marina basement parking, with photocell safety beam and commissioning.'
    },
    {
      label: 'Warehouse Barrier & Loops',
      prompt: 'Upgrade heavy cargo bay entrance in Al Wakrah with 1x 6m heavy duty boom barrier, dual-channel vehicle loop detector with 50m coil, safety photocell, and installation labor.'
    }
  ];

  var viewState = {
    quoteSearch: '',
    quoteStatus: 'all',
    invoiceSearch: '',
    invoiceStatus: 'all',
    invoiceScope: 'all',
    page: 1,
    pageSize: 6,
    draftTenantId: null,
    draftPlan: 'Enterprise',
    draftCycle: 'annual',
    draftSeats: 60
  };

  function estimateMonthly(planId, cycle, seats) {
    var tier = PLAN_TIERS.find(function (t) { return t.id === planId; }) || PLAN_TIERS[1];
    var extraSeats = Math.max(0, Number(seats) - tier.includedSeats);
    var gross = tier.baseMonthly + extraSeats * 45;
    return cycle === 'annual' ? Math.round(gross * 0.85) : gross;
  }

  function syncDraftWithTenant(tenant, prof) {
    if (viewState.draftTenantId !== tenant.id) {
      viewState.draftTenantId = tenant.id;
      viewState.draftPlan = tenant.plan;
      viewState.draftCycle = prof.cycle || 'monthly';
      viewState.draftSeats = tenant.seatLimit;
    }
  }

  function formatEmailTextFromDoc(doc, docKindLabel) {
    var lines = (doc.lineItems || []).map(function (li, i) {
      var qty = Number(li.qty) || 1;
      var unit = Number(li.unitPriceQar !== undefined ? li.unitPriceQar : li.unitPrice) || 0;
      var tot = Number(li.lineTotalQar !== undefined ? li.lineTotalQar : li.total) || (qty * unit);
      return (i + 1) + '. [' + (li.sku || 'ITEM') + '] ' + (li.description || li.desc) + ' — Qty ' + qty + ' × QAR ' + unit + ' = QAR ' + tot;
    }).join('\n');

    return (
      'Dear ' + (doc.customerName || 'Valued Client') + ',\n\n' +
      'Please find below our ' + docKindLabel + ' for ' + (doc.projectTitle || doc.docKind || 'Automatic Gate Works') + ' (' + (doc.siteLocation || 'Qatar') + '):\n\n' +
      lines + '\n' +
      (Number(doc.installationFeeQar) > 0 ? '\nInstallation & Commissioning Labor: QAR ' + doc.installationFeeQar : '') +
      (Number(doc.discountQar) > 0 ? '\nDiscount Applied: −QAR ' + doc.discountQar : '') +
      '\n\nTotal Payable: QAR ' + Number(doc.totalQar !== undefined ? doc.totalQar : doc.amount || 0).toLocaleString('en-US') + '\n' +
      (doc.warrantyTerms ? 'Warranty: ' + doc.warrantyTerms + '\n' : '') +
      (doc.notes ? 'Notes: ' + doc.notes + '\n' : '') +
      '\nBest regards,\nComunello Qatar Operations\ncomunelloqatar.com | comunelloqa@gmail.com'
    );
  }

  function findStockMatch(sku) {
    var inv = (global.LoamStore.getState().inventory || []);
    var up = String(sku || '').trim().toUpperCase();
    return inv.find(function (x) { return x.sku.toUpperCase() === up; }) || null;
  }

  function openAiQuoteBuilderModal(initial) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var st = Store.getState();
    var activeTenant = Store.getActiveTenant();
    var init = initial || {};

    var builderState = {
      step: init.manualOnly ? 'editor' : 'prompt',
      docType: init.docType === 'invoice' ? 'invoice' : 'quote',
      selectedTenantId: init.customerEmail ? 'custom' : activeTenant.id,
      customerName: init.customerName || activeTenant.name,
      customerEmail: init.customerEmail || (Store.getBillingProfile(activeTenant.id).billingEmail || activeTenant.supportEmail || ''),
      siteLocation: init.siteLocation || 'Doha, Qatar',
      includeInstallation: init.includeInstallation !== false,
      includeAmc: !!init.includeAmc,
      promptText: init.promptText || '',
      loading: false,
      errorMsg: '',
      modelUsed: '',
      projectTitle: init.projectTitle || 'Automatic Gate Supply & Installation',
      summary: '',
      lineItems: Array.isArray(init.lineItems) && init.lineItems.length ? init.lineItems : [],
      installationFeeQar: Number(init.installationFeeQar) || 1100,
      discountQar: Number(init.discountQar) || 0,
      warrantyTerms: '24 months Comunello Qatar hardware warranty & 12 months site workmanship',
      validityOrDueDays: 14,
      notes: '',
      emailDraftSubject: '',
      emailDraftBody: '',
      priorityTier: init.priorityTier || '',
      deductStock: true
    };

    function getBuilderPriority() {
      var info = Store.getDomainPriority(
        (builderState.customerEmail || '') + ' ' + (builderState.siteLocation || '') + ' ' + (builderState.customerName || '') + ' ' + (builderState.promptText || '')
      );
      if (builderState.priorityTier === 'gov' && info.rank < 3) {
        return { level: 'gov', rank: 3, label: '.GOV Priority', slaHours: 2, chipClass: 'chip--chartreuse' };
      }
      if (builderState.priorityTier === 'qa' && info.rank < 2) {
        return { level: 'qa', rank: 2, label: '.QA Priority', slaHours: 4, chipClass: 'chip--lilac' };
      }
      return info;
    }

    function computeTotals() {
      var subtotal = builderState.lineItems.reduce(function (s, li) {
        return s + (Math.max(1, Number(li.qty) || 1) * Math.max(0, Number(li.unitPriceQar) || 0));
      }, 0);
      var install = Math.max(0, Number(builderState.installationFeeQar) || 0);
      var disc = Math.max(0, Math.min(subtotal + install, Number(builderState.discountQar) || 0));
      return {
        subtotal: subtotal,
        install: install,
        disc: disc,
        total: Math.max(0, subtotal + install - disc)
      };
    }

    function renderModal() {
      var inventory = st.inventory || [];
      var errHtml = builderState.errorMsg
        ? '<div class="field-error-banner" role="alert" style="justify-content:space-between;align-items:center;gap:12px;">' +
            '<div class="row-center" style="gap:8px;flex-wrap:nowrap;">' + UI.icon('alert', 16) + '<span>' + UI.esc(builderState.errorMsg) + '</span></div>' +
            (builderState.step === 'prompt'
              ? '<button type="button" class="pill-btn pill-btn--sm" data-switch-manual>Manual Editor</button>'
              : '') +
          '</div>'
        : '';

      var bodyHtml = '';

      if (builderState.step === 'prompt') {
        var siteOptions =
          '<option value="custom"' + (builderState.selectedTenantId === 'custom' ? ' selected' : '') + '>Custom / Walk-in Qatar Client</option>' +
          st.tenants.map(function (t) {
            return '<option value="' + UI.esc(t.id) + '"' + (builderState.selectedTenantId === t.id ? ' selected' : '') + '>' + UI.esc(t.name) + ' (' + UI.esc(t.region) + ')</option>';
          }).join('');

        bodyHtml =
          '<div class="stack-md">' +
            errHtml +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="segmented">' +
                '<button type="button" class="segmented__tab' + (builderState.docType === 'quote' ? ' is-active' : '') + '" data-ai-doctype="quote">Customer Quote</button>' +
                '<button type="button" class="segmented__tab' + (builderState.docType === 'invoice' ? ' is-active' : '') + '" data-ai-doctype="invoice">Tax Invoice</button>' +
              '</div>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-switch-manual>Open Manual Editor →</button>' +
            '</div>' +

            '<div class="grid-2">' +
              '<div class="field-group">' +
                '<label for="ai-site-sel" class="caps-label">Qatar Client / Site</label>' +
                '<select id="ai-site-sel" class="select-input">' + siteOptions + '</select>' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="ai-cust-loc" class="caps-label">Site Location</label>' +
                '<input id="ai-cust-loc" class="pill-input" type="text" placeholder="e.g. Lusail Fox Hills, Qatar" value="' + UI.esc(builderState.siteLocation) + '" />' +
              '</div>' +
            '</div>' +

            '<div class="grid-2">' +
              '<div class="field-group">' +
                '<label for="ai-cust-name" class="caps-label">Customer / Company Name</label>' +
                '<input id="ai-cust-name" class="pill-input" type="text" placeholder="e.g. Al Kuwari Villa / Compound" value="' + UI.esc(builderState.customerName) + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="ai-cust-email" class="caps-label">Client Email (for Gmail Send)</label>' +
                '<input id="ai-cust-email" class="pill-input" type="email" placeholder="client@example.qa" value="' + UI.esc(builderState.customerEmail) + '" />' +
              '</div>' +
            '</div>' +

            '<div class="stack-xs">' +
              '<div class="row-between" style="align-items:center;">' +
                '<label for="ai-job-prompt" class="caps-label">Gate Job Description or Pasted Customer Email</label>' +
                '<div class="row-center" style="gap:6px;">' +
                  AI_PRESETS.map(function (p, idx) {
                    return '<button type="button" class="pill-btn pill-btn--sm" data-ai-preset="' + idx + '">' + UI.esc(p.label) + '</button>';
                  }).join('') +
                '</div>' +
              '</div>' +
              '<textarea id="ai-job-prompt" class="pill-input" rows="5" style="height:auto;padding:12px 14px;border-radius:16px;resize:vertical;font-family:var(--font-sans);" placeholder="Describe gate size, weight, motor/barrier type, ANPR/GSM requirements, or paste an inquiry email...">' + UI.esc(builderState.promptText) + '</textarea>' +
            '</div>' +

            '<div class="card-soil row-between" style="align-items:center;border:1px solid var(--hairline);">' +
              '<label class="row-center" style="gap:8px;cursor:pointer;">' +
                '<input id="ai-inc-install" type="checkbox"' + (builderState.includeInstallation ? ' checked' : '') + ' />' +
                '<span class="body-sm">Include Supply &amp; Installation Labor</span>' +
              '</label>' +
              '<label class="row-center" style="gap:8px;cursor:pointer;">' +
                '<input id="ai-inc-amc" type="checkbox"' + (builderState.includeAmc ? ' checked' : '') + ' />' +
                '<span class="body-sm">Include 1-Year Preventive AMC</span>' +
              '</label>' +
              '<span class="body-sm mono" style="color:var(--chartreuse);">Catalog: ' + inventory.length + ' SKUs</span>' +
            '</div>' +

            '<div class="row-between" style="align-items:center;padding-top:4px;">' +
              '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
              UI.splitCta({
                label: builderState.loading ? 'Generating QAR Breakdown...' : 'Generate with Gemini AI',
                variant: 'chartreuse',
                iconName: 'spark',
                attrs: 'data-ai-run' + (builderState.loading ? ' disabled' : '')
              }) +
            '</div>' +
          '</div>';
      } else {
        var totals = computeTotals();
        var itemRows = builderState.lineItems.map(function (li, idx) {
          var stock = findStockMatch(li.sku);
          var qty = Math.max(1, Number(li.qty) || 1);
          var unit = Math.max(0, Number(li.unitPriceQar) || 0);
          var stockChip = stock
            ? (stock.qty >= qty
                ? '<span class="chip chip--chartreuse" style="font-size:10px;">' + stock.qty + ' in stock</span>'
                : '<span class="chip chip--terracotta" style="font-size:10px;">Only ' + stock.qty + ' left</span>')
            : '<span class="chip" style="font-size:10px;">Service/Custom</span>';

          return (
            '<tr>' +
              '<td class="mono" style="font-size:12px;white-space:nowrap;">' +
                '<input class="pill-input mono" style="height:32px;padding:0 8px;width:125px;font-size:11.5px;" data-ed-sku="' + idx + '" value="' + UI.esc(li.sku) + '" />' +
              '</td>' +
              '<td>' +
                '<input class="pill-input" style="height:32px;padding:0 10px;font-size:13px;width:100%;" data-ed-desc="' + idx + '" value="' + UI.esc(li.description) + '" />' +
                '<div style="margin-top:4px;">' + stockChip + '</div>' +
              '</td>' +
              '<td style="width:74px;">' +
                '<input class="pill-input mono" type="number" min="1" style="height:32px;padding:0 8px;text-align:right;" data-ed-qty="' + idx + '" value="' + qty + '" />' +
              '</td>' +
              '<td style="width:110px;">' +
                '<input class="pill-input mono" type="number" min="0" style="height:32px;padding:0 8px;text-align:right;" data-ed-price="' + idx + '" value="' + unit + '" />' +
              '</td>' +
              '<td class="is-right mono tabular" style="font-weight:700;white-space:nowrap;">' + UI.formatMoney(qty * unit) + '</td>' +
              '<td class="is-right"><button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-ed-rm="' + idx + '">×</button></td>' +
            '</tr>'
          );
        }).join('');

        var skuSelectOpts = '<option value="">+ Add SKU from Inventory...</option>' + inventory.map(function (it) {
          return '<option value="' + UI.esc(it.sku) + '">' + UI.esc(it.sku) + ' — ' + UI.esc(it.name) + ' (QAR ' + it.priceQar + ' · ' + it.qty + ' avail)</option>';
        }).join('');

        var modalPriority = getBuilderPriority();
        bodyHtml =
          '<div class="stack-md">' +
            errHtml +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="row-center" style="gap:8px;">' +
                (builderState.modelUsed
                  ? '<span class="chip chip--chartreuse">' + UI.icon('spark', 12) + ' Prepared by ' + UI.esc(builderState.modelUsed) + '</span>'
                  : '<span class="chip">Manual Itemized Builder</span>') +
                '<span class="chip">' + (builderState.docType === 'invoice' ? 'Tax Invoice' : 'Customer Quote') + '</span>' +
                (modalPriority.rank > 1 ? '<span class="chip ' + UI.esc(modalPriority.chipClass) + '">' + UI.esc(modalPriority.label) + ' · ' + modalPriority.slaHours + 'h SLA</span>' : '') +
              '</div>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-back-prompt>← Back to Gemini Prompt</button>' +
            '</div>' +

            '<div class="grid-3" style="gap:12px;">' +
              '<div class="field-group">' +
                '<label for="ed-cust" class="caps-label">Customer Name</label>' +
                '<input id="ed-cust" class="pill-input" value="' + UI.esc(builderState.customerName) + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="ed-email" class="caps-label">Client Email</label>' +
                '<input id="ed-email" class="pill-input" value="' + UI.esc(builderState.customerEmail) + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="ed-loc" class="caps-label">Qatar Site Location</label>' +
                '<input id="ed-loc" class="pill-input" value="' + UI.esc(builderState.siteLocation) + '" />' +
              '</div>' +
            '</div>' +

            '<div class="field-group">' +
              '<label for="ed-proj" class="caps-label">Project / Job Title</label>' +
              '<input id="ed-proj" class="pill-input" value="' + UI.esc(builderState.projectTitle) + '" />' +
            '</div>' +

            '<div class="row-between" style="align-items:center;gap:10px;">' +
              '<select id="ed-add-sku" class="select-input" style="flex:1 1 auto;">' + skuSelectOpts + '</select>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-ed-add-custom>+ Add Custom / Labor Line</button>' +
            '</div>' +

            '<div class="table-wrap" style="max-height:260px;overflow-y:auto;">' +
              '<table class="data-table">' +
                '<thead>' +
                  '<tr><th>SKU</th><th>Description &amp; Stock</th><th class="is-right">Qty</th><th class="is-right">Unit (QAR)</th><th class="is-right">Line Total</th><th></th></tr>' +
                '</thead>' +
                '<tbody>' + (itemRows || '<tr><td colspan="6" class="body-sm" style="text-align:center;padding:18px;">Add at least one hardware SKU or custom line above.</td></tr>') + '</tbody>' +
              '</table>' +
            '</div>' +

            '<div class="grid-3" style="gap:12px;">' +
              '<div class="field-group">' +
                '<label for="ed-install" class="caps-label">Installation Fee (QAR)</label>' +
                '<input id="ed-install" class="pill-input mono" type="number" min="0" value="' + builderState.installationFeeQar + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="ed-disc" class="caps-label">Discount (QAR)</label>' +
                '<input id="ed-disc" class="pill-input mono" type="number" min="0" value="' + builderState.discountQar + '" />' +
              '</div>' +
              '<div class="card-soil stack-xs" style="justify-content:center;border:1px solid var(--hairline);">' +
                '<span class="caps-label">Grand Total (QAR)</span>' +
                '<span class="title-lg mono tabular" id="ed-grand-total" style="color:var(--chartreuse);">' + UI.formatMoney(totals.total) + '</span>' +
              '</div>' +
            '</div>' +

            '<div class="grid-2" style="gap:12px;">' +
              '<div class="field-group">' +
                '<label for="ed-warranty" class="caps-label">Warranty Terms</label>' +
                '<input id="ed-warranty" class="pill-input" value="' + UI.esc(builderState.warrantyTerms) + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="ed-notes" class="caps-label">Commercial Notes</label>' +
                '<input id="ed-notes" class="pill-input" value="' + UI.esc(builderState.notes) + '" />' +
              '</div>' +
            '</div>' +

            '<label class="row-center" style="gap:8px;cursor:pointer;">' +
              '<input id="ed-deduct-stock" type="checkbox"' + (builderState.deductStock ? ' checked' : '') + ' />' +
              '<span class="body-sm">Automatically deduct matched hardware SKUs from Gate Inventory when issuing an Invoice</span>' +
            '</label>' +

            '<div class="row-between" style="align-items:center;padding-top:8px;border-top:1px solid var(--hairline);flex-wrap:wrap;gap:10px;">' +
              '<div class="row-center" style="gap:8px;">' +
                '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
                '<button type="button" class="pill-btn" data-ed-send-gmail>' + UI.icon('mail', 14) + '<span>Draft in Gmail</span></button>' +
              '</div>' +
              '<div class="row-center" style="gap:8px;">' +
                '<button type="button" class="pill-btn" data-ed-save-quote>Save Quote</button>' +
                UI.splitCta({ label: 'Issue Tax Invoice', variant: 'chartreuse', iconName: 'check', attrs: 'data-ed-issue-inv' }) +
              '</div>' +
            '</div>' +
          '</div>';
      }

      var panel = UI.openModal(bodyHtml, {
        title: builderState.step === 'prompt' ? 'Prepare Quote or Invoice with Gemini AI' : 'Review & Edit Itemized QAR Document',
        wide: true
      });
      if (!panel) return;

      function syncPromptInputs() {
        var locEl = panel.querySelector('#ai-cust-loc');
        var nameEl = panel.querySelector('#ai-cust-name');
        var emailEl = panel.querySelector('#ai-cust-email');
        var pEl = panel.querySelector('#ai-job-prompt');
        var incInst = panel.querySelector('#ai-inc-install');
        var incAmc = panel.querySelector('#ai-inc-amc');
        if (locEl) builderState.siteLocation = locEl.value;
        if (nameEl) builderState.customerName = nameEl.value;
        if (emailEl) builderState.customerEmail = emailEl.value;
        if (pEl) builderState.promptText = pEl.value;
        if (incInst) builderState.includeInstallation = !!incInst.checked;
        if (incAmc) builderState.includeAmc = !!incAmc.checked;
      }

      function syncEditorInputs() {
        var cEl = panel.querySelector('#ed-cust');
        var eEl = panel.querySelector('#ed-email');
        var lEl = panel.querySelector('#ed-loc');
        var pEl = panel.querySelector('#ed-proj');
        var iEl = panel.querySelector('#ed-install');
        var dEl = panel.querySelector('#ed-disc');
        var wEl = panel.querySelector('#ed-warranty');
        var nEl = panel.querySelector('#ed-notes');
        var dsEl = panel.querySelector('#ed-deduct-stock');
        if (cEl) builderState.customerName = cEl.value.trim();
        if (eEl) builderState.customerEmail = eEl.value.trim();
        if (lEl) builderState.siteLocation = lEl.value.trim();
        if (pEl) builderState.projectTitle = pEl.value.trim();
        if (iEl) builderState.installationFeeQar = Math.max(0, Math.round(Number(iEl.value) || 0));
        if (dEl) builderState.discountQar = Math.max(0, Math.round(Number(dEl.value) || 0));
        if (wEl) builderState.warrantyTerms = wEl.value.trim();
        if (nEl) builderState.notes = nEl.value.trim();
        if (dsEl) builderState.deductStock = !!dsEl.checked;
      }

      if (builderState.step === 'prompt') {
        panel.querySelectorAll('[data-ai-doctype]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            syncPromptInputs();
            builderState.docType = btn.getAttribute('data-ai-doctype');
            renderModal();
          });
        });

        var siteSel = panel.querySelector('#ai-site-sel');
        if (siteSel) {
          siteSel.addEventListener('change', function () {
            syncPromptInputs();
            var val = siteSel.value;
            builderState.selectedTenantId = val;
            if (val !== 'custom') {
              var t = Store.getTenant(val);
              var p = Store.getBillingProfile(val);
              if (t) {
                builderState.customerName = t.name;
                builderState.customerEmail = (p && p.billingEmail) || t.supportEmail || '';
                builderState.siteLocation = t.region + ', Qatar';
              }
            }
            renderModal();
          });
        }

        panel.querySelectorAll('[data-ai-preset]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            syncPromptInputs();
            var pr = AI_PRESETS[Number(btn.getAttribute('data-ai-preset'))];
            if (pr) builderState.promptText = pr.prompt;
            renderModal();
          });
        });

        var switchMan = panel.querySelector('[data-switch-manual]');
        if (switchMan) {
          switchMan.addEventListener('click', function () {
            syncPromptInputs();
            builderState.errorMsg = '';
            builderState.step = 'editor';
            renderModal();
          });
        }

        var runBtn = panel.querySelector('[data-ai-run]');
        if (runBtn) {
          runBtn.addEventListener('click', function () {
            syncPromptInputs();
            if (!builderState.promptText.trim()) {
              builderState.errorMsg = 'Describe the gate requirements or select a quick template first.';
              renderModal();
              return;
            }
            builderState.loading = true;
            builderState.errorMsg = '';
            renderModal();

            var prioDraft = getBuilderPriority();
            fetch('/api/ai/quote-invoice', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                docType: builderState.docType,
                promptText: builderState.promptText,
                customerName: builderState.customerName,
                customerEmail: builderState.customerEmail,
                siteLocation: builderState.siteLocation,
                includeInstallation: builderState.includeInstallation,
                includeAmc: builderState.includeAmc,
                priorityTier: prioDraft.level,
                priorityDomains: (activeTenant.security && activeTenant.security.priorityDomains) || ['.qa', '.gov', '.gov.qa'],
                inventoryCatalog: (Store.getState().inventory || []).map(function (it) {
                  return {
                    sku: it.sku,
                    name: it.name,
                    category: it.category,
                    priceQar: it.priceQar,
                    qty: it.qty,
                    location: it.location
                  };
                })
              })
            })
              .then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (data) {
                  if (!r.ok) {
                    throw new Error(data.error || ('Gemini endpoint error (' + r.status + ')'));
                  }
                  return data;
                });
              })
              .then(function (aiDoc) {
                builderState.loading = false;
                builderState.errorMsg = '';
                builderState.modelUsed = aiDoc.model || 'gemini-4-hydrogen';
                builderState.customerName = aiDoc.customerName || builderState.customerName;
                builderState.customerEmail = aiDoc.customerEmail || builderState.customerEmail;
                builderState.siteLocation = aiDoc.siteLocation || builderState.siteLocation;
                builderState.projectTitle = aiDoc.projectTitle || builderState.projectTitle;
                builderState.summary = aiDoc.summary || '';
                builderState.lineItems = Array.isArray(aiDoc.lineItems) ? aiDoc.lineItems : [];
                builderState.installationFeeQar = Number(aiDoc.installationFeeQar) || 0;
                builderState.discountQar = Number(aiDoc.discountQar) || 0;
                builderState.warrantyTerms = aiDoc.warrantyTerms || builderState.warrantyTerms;
                builderState.validityOrDueDays = Number(aiDoc.validityOrDueDays) || 14;
                builderState.notes = aiDoc.notes || aiDoc.summary || '';
                builderState.emailDraftSubject = aiDoc.emailDraftSubject || '';
                builderState.emailDraftBody = aiDoc.emailDraftBody || '';
                builderState.priorityTier = aiDoc.priorityTier || builderState.priorityTier;
                builderState.step = 'editor';
                renderModal();
                UI.toast('Prepared itemized QAR ' + builderState.docType + ' with Gemini AI', 'chartreuse');
              })
              .catch(function (err) {
                builderState.loading = false;
                builderState.errorMsg = err.message || 'Unable to generate quote via Gemini AI.';
                renderModal();
              });
          });
        }
      } else {
        var backBtn = panel.querySelector('[data-back-prompt]');
        if (backBtn) {
          backBtn.addEventListener('click', function () {
            syncEditorInputs();
            builderState.step = 'prompt';
            renderModal();
          });
        }

        var addSkuSel = panel.querySelector('#ed-add-sku');
        if (addSkuSel) {
          addSkuSel.addEventListener('change', function () {
            syncEditorInputs();
            var sku = addSkuSel.value;
            var found = findStockMatch(sku);
            if (found) {
              builderState.lineItems.push({
                sku: found.sku,
                description: found.name,
                qty: 1,
                unitPriceQar: found.priceQar
              });
              renderModal();
            }
          });
        }

        var addCustomBtn = panel.querySelector('[data-ed-add-custom]');
        if (addCustomBtn) {
          addCustomBtn.addEventListener('click', function () {
            syncEditorInputs();
            builderState.lineItems.push({
              sku: 'SERVICE',
              description: 'Civil trenching, conduit & site commissioning work',
              qty: 1,
              unitPriceQar: 650
            });
            renderModal();
          });
        }

        panel.querySelectorAll('[data-ed-sku]').forEach(function (inp) {
          inp.addEventListener('change', function () {
            var idx = Number(inp.getAttribute('data-ed-sku'));
            if (builderState.lineItems[idx]) builderState.lineItems[idx].sku = inp.value.trim();
            renderModal();
          });
        });
        panel.querySelectorAll('[data-ed-desc]').forEach(function (inp) {
          inp.addEventListener('input', function () {
            var idx = Number(inp.getAttribute('data-ed-desc'));
            if (builderState.lineItems[idx]) builderState.lineItems[idx].description = inp.value;
          });
        });
        panel.querySelectorAll('[data-ed-qty]').forEach(function (inp) {
          inp.addEventListener('input', function () {
            var idx = Number(inp.getAttribute('data-ed-qty'));
            if (builderState.lineItems[idx]) builderState.lineItems[idx].qty = Math.max(1, Number(inp.value) || 1);
            var totEl = panel.querySelector('#ed-grand-total');
            if (totEl) totEl.textContent = UI.formatMoney(computeTotals().total);
          });
        });
        panel.querySelectorAll('[data-ed-price]').forEach(function (inp) {
          inp.addEventListener('input', function () {
            var idx = Number(inp.getAttribute('data-ed-price'));
            if (builderState.lineItems[idx]) builderState.lineItems[idx].unitPriceQar = Math.max(0, Number(inp.value) || 0);
            var totEl = panel.querySelector('#ed-grand-total');
            if (totEl) totEl.textContent = UI.formatMoney(computeTotals().total);
          });
        });
        panel.querySelectorAll('[data-ed-rm]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            syncEditorInputs();
            builderState.lineItems.splice(Number(btn.getAttribute('data-ed-rm')), 1);
            renderModal();
          });
        });

        ['#ed-install', '#ed-disc'].forEach(function (sel) {
          var el = panel.querySelector(sel);
          if (el) {
            el.addEventListener('input', function () {
              syncEditorInputs();
              var totEl = panel.querySelector('#ed-grand-total');
              if (totEl) totEl.textContent = UI.formatMoney(computeTotals().total);
            });
          }
        });

        var saveQuoteBtn = panel.querySelector('[data-ed-save-quote]');
        if (saveQuoteBtn) {
          saveQuoteBtn.addEventListener('click', function () {
            syncEditorInputs();
            if (!builderState.lineItems.length) {
              UI.toast('Add at least one hardware or service line item', 'terracotta');
              return;
            }
            var createdQuote = Store.createQuote({
              tenantId: builderState.selectedTenantId !== 'custom' ? builderState.selectedTenantId : activeTenant.id,
              customerName: builderState.customerName,
              customerEmail: builderState.customerEmail,
              siteLocation: builderState.siteLocation,
              projectTitle: builderState.projectTitle,
              priorityTier: getBuilderPriority().level,
              source: builderState.modelUsed ? 'Gemini AI' : 'Manual',
              status: 'Draft',
              lineItems: builderState.lineItems,
              installationFeeQar: builderState.installationFeeQar,
              discountQar: builderState.discountQar,
              warrantyTerms: builderState.warrantyTerms,
              validityOrDueDays: builderState.validityOrDueDays,
              notes: builderState.notes
            });
            UI.closeModal();
            global.LoamApp.rerender();
            UI.toast('Saved Quote ' + createdQuote.number + ' (' + UI.formatMoney(createdQuote.totalQar) + ')', 'chartreuse');
          });
        }

        var issueInvBtn = panel.querySelector('[data-ed-issue-inv]');
        if (issueInvBtn) {
          issueInvBtn.addEventListener('click', function () {
            syncEditorInputs();
            if (!builderState.lineItems.length) {
              UI.toast('Add at least one hardware or service line item', 'terracotta');
              return;
            }
            var res = Store.createCustomInvoice({
              tenantId: builderState.selectedTenantId !== 'custom' ? builderState.selectedTenantId : activeTenant.id,
              customerName: builderState.customerName,
              customerEmail: builderState.customerEmail,
              siteLocation: builderState.siteLocation,
              projectTitle: builderState.projectTitle,
              priorityTier: getBuilderPriority().level,
              docKind: builderState.modelUsed ? 'Gemini AI Invoice' : 'Hardware & Install',
              plan: 'Project',
              lineItems: builderState.lineItems,
              installationFeeQar: builderState.installationFeeQar,
              discountQar: builderState.discountQar,
              notes: builderState.notes
            }, builderState.deductStock);
            UI.closeModal();
            global.LoamApp.rerender();
            var stockMsg = res.deducted.length ? ' · deducted ' + res.deducted.length + ' SKU(s) from inventory' : '';
            UI.toast('Issued Invoice ' + res.invoice.number + ' (' + UI.formatMoney(res.invoice.amount) + ')' + stockMsg, 'chartreuse');
          });
        }

        var gmailBtn = panel.querySelector('[data-ed-send-gmail]');
        if (gmailBtn) {
          gmailBtn.addEventListener('click', function () {
            syncEditorInputs();
            var totalsNow = computeTotals();
            var subj = builderState.emailDraftSubject ||
              ('Comunello Qatar ' + (builderState.docType === 'invoice' ? 'Invoice' : 'Quotation') + ' — ' + builderState.projectTitle);
            var body = builderState.emailDraftBody || formatEmailTextFromDoc({
              customerName: builderState.customerName,
              projectTitle: builderState.projectTitle,
              siteLocation: builderState.siteLocation,
              lineItems: builderState.lineItems,
              installationFeeQar: builderState.installationFeeQar,
              discountQar: builderState.discountQar,
              totalQar: totalsNow.total,
              warrantyTerms: builderState.warrantyTerms,
              notes: builderState.notes
            }, builderState.docType === 'invoice' ? 'Tax Invoice' : 'Quotation');
            UI.closeModal();
            global.LoamApp.openMailComposeWithDraft({
              mode: 'compose',
              to: builderState.customerEmail || '',
              subject: subj,
              body: body
            });
          });
        }
      }
    }

    renderModal();
  }

  function openQuoteDrawer(quoteId) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var q = (Store.getState().quotes || []).find(function (x) { return x.id === quoteId; });
    if (!q) return;

    var statusChip = q.status === 'Converted'
      ? 'chip--chartreuse'
      : q.status === 'Approved'
        ? 'chip--chartreuse'
        : q.status === 'Sent'
          ? 'chip--lilac'
          : '';

    var linesHtml = (q.lineItems || []).map(function (li) {
      var stock = findStockMatch(li.sku);
      var stockLabel = stock
        ? (stock.qty >= li.qty ? 'In stock (' + stock.qty + ')' : 'Short stock (' + stock.qty + ' avail)')
        : 'Custom / Service';
      return (
        '<div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--hairline);align-items:center;">' +
          '<div class="stack-xs" style="gap:2px;">' +
            '<span style="font-weight:600;font-size:14px;">' + UI.esc(li.description) + '</span>' +
            '<span class="body-sm mono">' + UI.esc(li.sku) + ' · Qty ' + li.qty + ' × ' + UI.formatMoney(li.unitPriceQar) + ' · ' + UI.esc(stockLabel) + '</span>' +
          '</div>' +
          '<span class="mono" style="font-weight:700;">' + UI.formatMoney(li.lineTotalQar) + '</span>' +
        '</div>'
      );
    }).join('');

    var qPrio = Store.getDomainPriority(q.customerEmail || q.siteLocation || '');
    if (q.priorityTier === 'gov' && qPrio.rank < 3) qPrio = { level: 'gov', rank: 3, label: '.GOV Priority', slaHours: 2, chipClass: 'chip--chartreuse' };
    else if (q.priorityTier === 'qa' && qPrio.rank < 2) qPrio = { level: 'qa', rank: 2, label: '.QA Priority', slaHours: 4, chipClass: 'chip--lilac' };

    var html =
      '<div class="row-between" style="align-items:center;">' +
        '<div class="row-center" style="gap:8px;">' +
          '<span class="chip ' + statusChip + '">' + UI.esc(q.status) + '</span>' +
          '<span class="chip">' + UI.esc(q.source || 'Manual') + '</span>' +
          (qPrio.rank > 1 ? '<span class="chip ' + UI.esc(qPrio.chipClass) + '">' + UI.esc(qPrio.label) + ' · ' + qPrio.slaHours + 'h SLA</span>' : '') +
        '</div>' +
        '<span class="mono body-sm">Valid until ' + UI.esc(q.validUntil) + '</span>' +
      '</div>' +

      '<div class="card-soil grid-2" style="gap:12px;border:1px solid var(--hairline);">' +
        '<div class="stack-xs"><span class="caps-label">Customer</span><span style="font-weight:700;">' + UI.esc(q.customerName) + '</span><span class="body-sm mono">' + UI.esc(q.customerEmail || '—') + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">Qatar Site</span><span>' + UI.esc(q.siteLocation) + '</span><span class="body-sm">' + UI.esc(q.projectTitle) + '</span></div>' +
      '</div>' +

      '<div class="stack-xs">' +
        '<span class="caps-label">Itemized Breakdown</span>' +
        linesHtml +
        (q.installationFeeQar
          ? '<div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--hairline);"><span class="body-sm">Installation &amp; Commissioning Labor</span><span class="mono">' + UI.formatMoney(q.installationFeeQar) + '</span></div>'
          : '') +
        (q.discountQar
          ? '<div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--hairline);"><span class="body-sm">Commercial Discount</span><span class="mono">−' + UI.formatMoney(q.discountQar) + '</span></div>'
          : '') +
        '<div class="row-between" style="padding-top:12px;align-items:baseline;">' +
          '<span style="font-weight:700;font-size:16px;">Quote Total</span>' +
          '<span class="title-lg tabular" style="color:var(--chartreuse);">' + UI.formatMoney(q.totalQar) + '</span>' +
        '</div>' +
      '</div>' +

      (q.notes || q.warrantyTerms
        ? '<div class="card-soil stack-xs" style="border:1px solid var(--hairline);">' +
            (q.warrantyTerms ? '<div class="body-sm"><strong>Warranty:</strong> ' + UI.esc(q.warrantyTerms) + '</div>' : '') +
            (q.notes ? '<div class="body-sm"><strong>Notes:</strong> ' + UI.esc(q.notes) + '</div>' : '') +
          '</div>'
        : '') +

      (q.status !== 'Converted'
        ? '<label class="row-center" style="gap:8px;cursor:pointer;">' +
            '<input id="qt-deduct-check" type="checkbox" checked />' +
            '<span class="body-sm">Deduct matched SKUs from Gate Inventory on conversion</span>' +
          '</label>'
        : '<div class="body-sm mono" style="color:var(--chartreuse);">Converted to Invoice ' + UI.esc(q.convertedInvoiceNumber || '') + '</div>') +

      '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:14px;border-top:1px solid var(--hairline);flex-wrap:wrap;gap:8px;">' +
        '<div class="row-center" style="gap:8px;">' +
          '<button type="button" class="pill-btn pill-btn--sm" data-qt-csv>' + UI.icon('download', 13) + '<span>CSV</span></button>' +
          '<button type="button" class="pill-btn pill-btn--sm" data-qt-gmail>' + UI.icon('mail', 13) + '<span>Email Quote</span></button>' +
          (q.status === 'Draft' ? '<button type="button" class="pill-btn pill-btn--sm" data-qt-mark="Sent">Mark Sent</button>' : '') +
          (q.status !== 'Converted' && q.status !== 'Approved' ? '<button type="button" class="pill-btn pill-btn--sm" data-qt-mark="Approved">Approve</button>' : '') +
        '</div>' +
        (q.status !== 'Converted'
          ? UI.splitCta({ label: 'Convert to Invoice', variant: 'chartreuse', iconName: 'check', attrs: 'data-qt-convert' })
          : '') +
      '</div>';

    var drawer = UI.openDrawer(html, { title: q.number });
    if (!drawer) return;

    var csvBtn = drawer.querySelector('[data-qt-csv]');
    if (csvBtn) {
      csvBtn.addEventListener('click', function () {
        var rows = (q.lineItems || []).map(function (li) {
          return [q.number, q.date, q.customerName, q.siteLocation, li.sku, li.description, li.qty, li.unitPriceQar, li.lineTotalQar, q.status];
        });
        UI.exportCsv(q.number.toLowerCase() + '.csv', ['quote', 'date', 'customer', 'location', 'sku', 'description', 'qty', 'unit_qar', 'total_qar', 'status'], rows);
      });
    }

    var gmailBtn = drawer.querySelector('[data-qt-gmail]');
    if (gmailBtn) {
      gmailBtn.addEventListener('click', function () {
        var body = formatEmailTextFromDoc(q, 'Quotation ' + q.number);
        UI.closeModal();
        global.LoamApp.openMailComposeWithDraft({
          mode: 'compose',
          to: q.customerEmail || '',
          subject: 'Comunello Qatar Quotation ' + q.number + ' — ' + q.projectTitle,
          body: body
        });
      });
    }

    drawer.querySelectorAll('[data-qt-mark]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nextSt = btn.getAttribute('data-qt-mark');
        Store.updateQuoteStatus(q.id, nextSt);
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast('Quote ' + q.number + ' marked ' + nextSt, 'chartreuse');
      });
    });

    var convBtn = drawer.querySelector('[data-qt-convert]');
    if (convBtn) {
      convBtn.addEventListener('click', function () {
        var deductCheck = drawer.querySelector('#qt-deduct-check');
        var shouldDeduct = deductCheck ? !!deductCheck.checked : true;
        var res = Store.convertQuoteToInvoice(q.id, shouldDeduct);
        UI.closeModal();
        global.LoamApp.rerender();
        if (res && res.invoice) {
          var sfx = res.deducted.length ? ' · deducted ' + res.deducted.length + ' SKU(s) from inventory' : '';
          UI.toast('Converted ' + q.number + ' → Invoice ' + res.invoice.number + sfx, 'chartreuse');
        }
      });
    }
  }

  function openChangePlanModal(tenant, prof, onDone) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var chosenPlan = viewState.draftPlan || tenant.plan;
    var chosenCycle = viewState.draftCycle || prof.cycle || 'monthly';
    var chosenSeats = Number(viewState.draftSeats) || tenant.seatLimit;

    function renderModalContent() {
      var monthlyEst = estimateMonthly(chosenPlan, chosenCycle, chosenSeats);
      var annualSavings = chosenCycle === 'annual'
        ? (estimateMonthly(chosenPlan, 'monthly', chosenSeats) - monthlyEst) * 12
        : 0;

      var cardsHtml = PLAN_TIERS.map(function (t) {
        var active = t.id === chosenPlan;
        var price = chosenCycle === 'annual' ? Math.round(t.baseMonthly * 0.85) : t.baseMonthly;
        return (
          '<button type="button" class="card-soil stack-xs" data-pick-plan="' + t.id + '" style="text-align:left;border:1.5px solid ' + (active ? 'var(--chartreuse)' : 'var(--hairline)') + ';padding:18px;">' +
            '<div class="row-between" style="align-items:center;">' +
              '<span style="font-weight:700;font-size:16px;color:var(--bone);">' + t.id + '</span>' +
              (active ? '<span class="chip chip--chartreuse">Selected</span>' : '') +
            '</div>' +
            '<div class="title-md tabular" style="color:var(--bone);">' + UI.formatMoney(price) + '<span class="body-sm">/mo</span></div>' +
            '<div class="body-sm mono">' + t.includedSeats + ' seats · ' + t.apiCap + '</div>' +
            '<p class="body-sm">' + UI.esc(t.desc) + '</p>' +
          '</button>'
        );
      }).join('');

      var html =
        '<div class="stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<span class="body-muted">Select AMC tier and cadence for <strong>' + UI.esc(tenant.name) + '</strong>.</span>' +
            '<div class="segmented">' +
              '<button type="button" class="segmented__tab' + (chosenCycle === 'monthly' ? ' is-active' : '') + '" data-pick-cycle="monthly">Monthly</button>' +
              '<button type="button" class="segmented__tab' + (chosenCycle === 'annual' ? ' is-active' : '') + '" data-pick-cycle="annual">Annual (−15%)</button>' +
            '</div>' +
          '</div>' +
          '<div class="grid-3" style="gap:14px;">' + cardsHtml + '</div>' +
          '<div class="card-soil stack-sm" style="border:1px solid var(--hairline);">' +
            '<div class="row-between" style="align-items:center;">' +
              '<label for="modal-seat-slider" style="font-weight:600;font-size:14px;">Licensed Operator Seats</label>' +
              '<span class="mono" style="font-size:14px;color:var(--chartreuse);font-weight:600;" id="modal-seat-val">' + chosenSeats + ' seats</span>' +
            '</div>' +
            '<input id="modal-seat-slider" class="rollout-slider" type="range" min="10" max="150" step="5" value="' + chosenSeats + '" />' +
            '<div class="row-between" style="align-items:baseline;padding-top:6px;border-top:1px solid var(--hairline);">' +
              '<span class="body-sm">New recurring total (' + chosenCycle + ')' + (annualSavings > 0 ? ' · Saving ' + UI.formatMoney(annualSavings) + '/yr' : '') + '</span>' +
              '<span class="title-md tabular" style="color:var(--chartreuse);">' + UI.formatMoney(monthlyEst) + '/mo</span>' +
            '</div>' +
          '</div>' +
          '<div class="row-between" style="align-items:center;">' +
            '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
            UI.splitCta({ label: 'Apply AMC Change', variant: 'chartreuse', iconName: 'check', attrs: 'data-apply-plan' }) +
          '</div>' +
        '</div>';

      var panel = UI.openModal(html, { title: 'Manage AMC Contract Plan', wide: true });
      if (!panel) return;

      panel.querySelectorAll('[data-pick-plan]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          chosenPlan = btn.getAttribute('data-pick-plan');
          var tier = PLAN_TIERS.find(function (t) { return t.id === chosenPlan; });
          if (tier && chosenSeats < tier.includedSeats) chosenSeats = tier.includedSeats;
          renderModalContent();
        });
      });

      panel.querySelectorAll('[data-pick-cycle]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          chosenCycle = btn.getAttribute('data-pick-cycle');
          renderModalContent();
        });
      });

      var slider = panel.querySelector('#modal-seat-slider');
      if (slider) {
        slider.addEventListener('input', function () {
          chosenSeats = Number(slider.value);
          renderModalContent();
        });
      }

      var applyBtn = panel.querySelector('[data-apply-plan]');
      if (applyBtn) {
        applyBtn.addEventListener('click', function () {
          Store.changeTenantPlan(tenant.id, chosenPlan, chosenCycle, chosenSeats);
          viewState.draftPlan = chosenPlan;
          viewState.draftCycle = chosenCycle;
          viewState.draftSeats = chosenSeats;
          UI.closeModal();
          global.LoamApp.rerender();
          UI.toast('Updated ' + tenant.name + ' to ' + chosenPlan + ' (' + chosenSeats + ' seats)', 'chartreuse');
          if (typeof onDone === 'function') onDone();
        });
      }
    }

    renderModalContent();
  }

  function openPaymentMethodModal(tenant, prof) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var html =
      '<form id="loam-card-form" class="stack-md">' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="pm-brand" class="caps-label">Payment Method Type</label>' +
            '<select id="pm-brand" class="select-input">' +
              ['QNB Corporate Card', 'QIB Corporate IBAN', 'Wire Transfer', 'Corporate Card'].map(function (b) {
                return '<option value="' + b + '"' + (prof.cardBrand === b ? ' selected' : '') + '>' + b + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="pm-last4" class="caps-label">Last 4 Digits</label>' +
            '<input id="pm-last4" class="pill-input mono" type="text" maxlength="4" pattern="[0-9]{4}" required value="' + UI.esc(prof.cardLast4) + '" />' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="pm-exp" class="caps-label">Expiration (MM/YYYY)</label>' +
            '<input id="pm-exp" class="pill-input mono" type="text" required value="' + UI.esc(prof.cardExp) + '" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="pm-tax" class="caps-label">Qatar CR / Tax ID</label>' +
            '<input id="pm-tax" class="pill-input mono" type="text" value="' + UI.esc(prof.taxId) + '" />' +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Save Payment Method', variant: 'chartreuse', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: 'Update Payment Method' });
    if (!panel) return;

    var form = panel.querySelector('#loam-card-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        Store.updateBillingProfile(tenant.id, {
          cardBrand: form.querySelector('#pm-brand').value,
          cardLast4: form.querySelector('#pm-last4').value.trim().slice(-4) || prof.cardLast4,
          cardExp: form.querySelector('#pm-exp').value.trim() || prof.cardExp,
          taxId: form.querySelector('#pm-tax').value.trim()
        });
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast('Updated payment method for ' + tenant.name, 'chartreuse');
      });
    }
  }

  function openInvoiceDrawer(invoiceId) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var inv = st.invoices.find(function (i) { return i.id === invoiceId; });
    if (!inv) return;
    var tenant = Store.getTenant(inv.tenantId);
    var prof = Store.getBillingProfile(inv.tenantId);
    var custName = inv.customerName || (tenant ? tenant.name : inv.tenantId);
    var custEmail = inv.customerEmail || (prof && prof.billingEmail) || '';

    var itemsHtml = (inv.lineItems || []).map(function (li) {
      return (
        '<div class="row-between" style="padding:12px 0;border-bottom:1px solid var(--hairline);align-items:center;">' +
          '<div class="stack-xs" style="gap:2px;">' +
            '<span style="font-weight:600;font-size:14px;">' + UI.esc(li.desc) + '</span>' +
            '<span class="body-sm mono">' + (li.sku ? UI.esc(li.sku) + ' · ' : '') + 'Qty ' + li.qty + '</span>' +
          '</div>' +
          '<span class="mono" style="font-weight:600;font-size:14px;">' + UI.formatMoney(li.total) + '</span>' +
        '</div>'
      );
    }).join('');

    var invPrio = Store.getDomainPriority(custEmail || inv.siteLocation || '');
    if (inv.priorityTier === 'gov' && invPrio.rank < 3) invPrio = { level: 'gov', rank: 3, label: '.GOV Priority', slaHours: 2, chipClass: 'chip--chartreuse' };
    else if (inv.priorityTier === 'qa' && invPrio.rank < 2) invPrio = { level: 'qa', rank: 2, label: '.QA Priority', slaHours: 4, chipClass: 'chip--lilac' };

    var html =
      '<div class="row-between" style="align-items:center;">' +
        '<div class="row-center" style="gap:8px;">' +
          '<span class="chip ' + (inv.status === 'Paid' ? 'chip--chartreuse' : 'chip--terracotta') + '">' + UI.esc(inv.status) + '</span>' +
          (inv.docKind ? '<span class="chip">' + UI.esc(inv.docKind) + '</span>' : '') +
          (invPrio.rank > 1 ? '<span class="chip ' + UI.esc(invPrio.chipClass) + '">' + UI.esc(invPrio.label) + '</span>' : '') +
        '</div>' +
        '<span class="mono body-sm">Issued ' + UI.esc(inv.date) + '</span>' +
      '</div>' +

      '<div class="card-soil grid-2" style="gap:14px;border:1px solid var(--hairline);">' +
        '<div class="stack-xs"><span class="caps-label">Billed Client</span><span style="font-weight:700;">' + UI.esc(custName) + '</span><span class="body-sm mono">' + UI.esc(custEmail) + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">Scope / Location</span><span class="body-sm">' + UI.esc(inv.siteLocation || (tenant ? tenant.region : 'Qatar')) + '</span><span class="body-sm">' + UI.esc(inv.plan) + (inv.seats ? ' · ' + inv.seats + ' seats' : '') + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">Payment Method</span><span class="mono body-sm">' + UI.esc(prof.cardBrand) + ' •••• ' + UI.esc(prof.cardLast4) + '</span></div>' +
        '<div class="stack-xs"><span class="caps-label">CR / Tax ID</span><span class="mono body-sm">' + UI.esc(prof.taxId) + '</span></div>' +
      '</div>' +

      '<div class="stack-xs">' +
        '<span class="caps-label">Itemized Charges (QAR)</span>' +
        itemsHtml +
        '<div class="row-between" style="padding-top:14px;align-items:baseline;">' +
          '<span style="font-weight:700;font-size:16px;">Total Due</span>' +
          '<span class="title-lg tabular" style="color:var(--chartreuse);">' + UI.formatMoney(inv.amount) + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:16px;border-top:1px solid var(--hairline);flex-wrap:wrap;gap:8px;">' +
        '<div class="row-center" style="gap:8px;">' +
          '<button type="button" class="pill-btn pill-btn--sm" data-download-receipt>' + UI.icon('download', 13) + '<span>CSV</span></button>' +
          '<button type="button" class="pill-btn pill-btn--sm" data-email-receipt>' + UI.icon('mail', 13) + '<span>Email Invoice</span></button>' +
        '</div>' +
        (inv.status !== 'Paid'
          ? UI.splitCta({ label: 'Mark Paid', variant: 'chartreuse', iconName: 'check', attrs: 'data-mark-inv-paid' })
          : '<span class="body-sm mono">Settled via ' + UI.esc(prof.cardBrand) + ' ' + UI.esc(prof.cardLast4) + '</span>') +
      '</div>';

    var drawer = UI.openDrawer(html, { title: inv.number });
    if (!drawer) return;

    var dlBtn = drawer.querySelector('[data-download-receipt]');
    if (dlBtn) {
      dlBtn.addEventListener('click', function () {
        var rows = (inv.lineItems || []).map(function (li) {
          return [inv.number, inv.date, custName, li.sku || '', li.desc, li.qty, li.total, inv.status];
        });
        UI.exportCsv(inv.number.toLowerCase() + '.csv', ['invoice', 'date', 'customer', 'sku', 'description', 'qty', 'amount_qar', 'status'], rows);
      });
    }

    var emailBtn = drawer.querySelector('[data-email-receipt]');
    if (emailBtn) {
      emailBtn.addEventListener('click', function () {
        var body = formatEmailTextFromDoc({
          customerName: custName,
          projectTitle: inv.docKind || inv.plan,
          siteLocation: inv.siteLocation || 'Qatar',
          lineItems: inv.lineItems,
          amount: inv.amount,
          notes: inv.notes || ''
        }, 'Tax Invoice ' + inv.number + ' (' + inv.status + ')');
        UI.closeModal();
        global.LoamApp.openMailComposeWithDraft({
          mode: 'compose',
          to: custEmail,
          subject: 'Comunello Qatar Tax Invoice ' + inv.number + ' — QAR ' + inv.amount,
          body: body
        });
      });
    }

    var paidBtn = drawer.querySelector('[data-mark-inv-paid]');
    if (paidBtn) {
      paidBtn.addEventListener('click', function () {
        Store.markInvoicePaid(inv.id);
        UI.closeModal();
        global.LoamApp.rerender();
        UI.toast('Marked ' + inv.number + ' as Paid (audit event recorded)', 'chartreuse');
      });
    }
  }

  function renderBilling(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();
    var prof = Store.getBillingProfile(tenant.id);
    syncDraftWithTenant(tenant, prof);

    var quotes = Array.isArray(st.quotes) ? st.quotes : [];
    var filteredQuotes = quotes.filter(function (q) {
      if (viewState.quoteStatus !== 'all' && q.status !== viewState.quoteStatus) return false;
      if (viewState.quoteSearch.trim()) {
        var s = viewState.quoteSearch.trim().toLowerCase();
        var hay = (q.number + ' ' + q.customerName + ' ' + q.projectTitle + ' ' + q.siteLocation + ' ' + q.status).toLowerCase();
        if (hay.indexOf(s) === -1) return false;
      }
      return true;
    });

    var openQuotesPipeline = quotes.filter(function (q) { return q.status !== 'Converted'; });
    var pipelineQar = openQuotesPipeline.reduce(function (sum, q) { return sum + (Number(q.totalQar) || 0); }, 0);
    var openInvoices = st.invoices.filter(function (i) { return i.status !== 'Paid'; });
    var openInvTotal = openInvoices.reduce(function (sum, i) { return sum + (Number(i.amount) || 0); }, 0);
    var lowStockCount = (st.inventory || []).filter(function (i) { return Number(i.qty) <= Number(i.minQty); }).length;

    var estMonthly = estimateMonthly(viewState.draftPlan, viewState.draftCycle, viewState.draftSeats);
    var monthlyWithoutDisc = estimateMonthly(viewState.draftPlan, 'monthly', viewState.draftSeats);
    var estAnnualSavings = viewState.draftCycle === 'annual' ? (monthlyWithoutDisc - estMonthly) * 12 : 0;
    var hasEstimateChange = (
      viewState.draftPlan !== tenant.plan ||
      viewState.draftCycle !== prof.cycle ||
      Number(viewState.draftSeats) !== Number(tenant.seatLimit)
    );

    /* Filter invoices */
    var filteredInvoices = st.invoices.filter(function (inv) {
      if (viewState.invoiceScope === 'active' && inv.tenantId !== tenant.id) return false;
      if (viewState.invoiceStatus !== 'all' && inv.status !== viewState.invoiceStatus) return false;
      if (viewState.invoiceSearch.trim()) {
        var q = viewState.invoiceSearch.trim().toLowerCase();
        var t = Store.getTenant(inv.tenantId);
        var hay = (inv.number + ' ' + (inv.customerName || '') + ' ' + inv.plan + ' ' + inv.status + ' ' + inv.date + ' ' + (t ? t.name : '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var totalPages = Math.max(1, Math.ceil(filteredInvoices.length / viewState.pageSize));
    if (viewState.page > totalPages) viewState.page = totalPages;
    var pagedInvoices = filteredInvoices.slice((viewState.page - 1) * viewState.pageSize, viewState.page * viewState.pageSize);

    var quoteRowsHtml = filteredQuotes.map(function (q) {
      var stChip = q.status === 'Converted' || q.status === 'Approved'
        ? 'chip--chartreuse'
        : q.status === 'Sent'
          ? 'chip--lilac'
          : '';
      var qPrio = Store.getDomainPriority(q.customerEmail || q.siteLocation || '');
      if (q.priorityTier === 'gov' && qPrio.rank < 3) qPrio = { level: 'gov', rank: 3, label: '.GOV Priority', chipClass: 'chip--chartreuse' };
      else if (q.priorityTier === 'qa' && qPrio.rank < 2) qPrio = { level: 'qa', rank: 2, label: '.QA Priority', chipClass: 'chip--lilac' };
      return (
        '<tr class="is-clickable" data-open-quote="' + UI.esc(q.id) + '">' +
          '<td class="mono" style="font-weight:700;white-space:nowrap;">' + UI.esc(q.number) + '</td>' +
          '<td><div style="font-weight:600;">' + UI.esc(q.customerName) + (qPrio.rank > 1 ? ' <span class="chip ' + UI.esc(qPrio.chipClass) + '" style="margin-left:4px;height:19px;font-size:10px;">' + UI.esc(qPrio.label) + '</span>' : '') + '</div><div class="body-sm">' + UI.esc(q.siteLocation) + '</div></td>' +
          '<td>' + UI.esc(q.projectTitle) + '</td>' +
          '<td class="mono" style="font-size:12px;">' + UI.esc(q.validUntil) + '</td>' +
          '<td class="is-right tabular mono" style="font-weight:700;">' + UI.formatMoney(q.totalQar) + '</td>' +
          '<td><span class="chip ' + stChip + '">' + UI.esc(q.status) + '</span></td>' +
          '<td class="is-right"><button type="button" class="pill-btn pill-btn--sm" data-open-quote="' + UI.esc(q.id) + '">Inspect</button></td>' +
        '</tr>'
      );
    }).join('');

    var invoiceRowsHtml = pagedInvoices.map(function (inv) {
      var t = Store.getTenant(inv.tenantId);
      var cust = inv.customerName || (t ? t.name : inv.tenantId);
      var invEmail = inv.customerEmail || (t ? t.supportEmail : '');
      var invPrio = Store.getDomainPriority(invEmail || inv.siteLocation || '');
      if (inv.priorityTier === 'gov' && invPrio.rank < 3) invPrio = { level: 'gov', rank: 3, label: '.GOV Priority', chipClass: 'chip--chartreuse' };
      else if (inv.priorityTier === 'qa' && invPrio.rank < 2) invPrio = { level: 'qa', rank: 2, label: '.QA Priority', chipClass: 'chip--lilac' };
      var statusChip = inv.status === 'Paid'
        ? '<span class="chip chip--chartreuse">Paid</span>'
        : '<span class="chip chip--terracotta">' + UI.esc(inv.status) + '</span>';
      return (
        '<tr class="is-clickable" data-open-invoice="' + UI.esc(inv.id) + '">' +
          '<td class="mono" style="font-weight:600;">' + UI.esc(inv.number) + '</td>' +
          '<td>' + UI.esc(cust) + (invPrio.rank > 1 ? ' <span class="chip ' + UI.esc(invPrio.chipClass) + '" style="margin-left:4px;height:19px;font-size:10px;">' + UI.esc(invPrio.label) + '</span>' : '') + '</td>' +
          '<td class="mono" style="font-size:12.5px;">' + UI.esc(inv.date) + '</td>' +
          '<td>' + UI.esc(inv.docKind || inv.plan) + '</td>' +
          '<td class="is-right tabular">' + (inv.overage ? UI.formatMoney(inv.overage) : '—') + '</td>' +
          '<td class="is-right tabular" style="font-weight:700;">' + UI.formatMoney(inv.amount) + '</td>' +
          '<td>' + statusChip + '</td>' +
          '<td class="is-right"><button type="button" class="pill-btn pill-btn--sm" data-open-invoice="' + UI.esc(inv.id) + '">Receipt</button></td>' +
        '</tr>'
      );
    }).join('');

    container.innerHTML =
      '<div class="view-stack">' +
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Quotes, Invoices &amp; AMC Billing (QAR)</h1>' +
              '<p class="body-muted measure">Generate itemized QAR Quotes and Tax Invoices automatically with Gemini AI from live Comunello gate inventory, convert approved quotes to invoices with stock deduction, and manage Qatar AMC tiers.</p>' +
            '</div>' +
            '<div class="row-center" style="gap:10px;">' +
              '<button type="button" class="pill-btn" data-open-manual-quote>' + UI.icon('plus', 14) + '<span>Manual Quote</span></button>' +
              '<button type="button" class="pill-btn" data-open-plan-modal>' + UI.icon('billing', 14) + '<span>AMC Plan</span></button>' +
              UI.splitCta({ label: 'AI Quote / Invoice (Gemini)', variant: 'chartreuse', iconName: 'spark', attrs: 'data-open-ai-quote' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="grid-4" aria-label="Commercial metrics">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Open Quote Pipeline</span>' +
            '<span class="metric-value" style="font-size:clamp(22px,1.9vw,30px);">' + UI.formatMoney(pipelineQar) + '</span>' +
            '<span class="body-sm">' + openQuotesPipeline.length + ' active proposal(s)</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Open Receivables</span>' +
            '<span class="metric-value" style="font-size:clamp(22px,1.9vw,30px);">' + UI.formatMoney(openInvTotal) + '</span>' +
            '<span class="body-sm">' + openInvoices.length + ' unpaid invoice(s)</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Active Site AMC</span>' +
            '<span class="metric-value" style="font-size:clamp(22px,1.9vw,30px);">' + UI.formatMoney(tenant.mrr) + '</span>' +
            '<span class="body-sm">' + UI.esc(tenant.plan) + ' · ' + (prof.cycle === 'annual' ? 'Annual (−15%)' : 'Monthly') + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Inventory Readiness</span>' +
            '<span class="metric-value" style="color:' + (lowStockCount > 0 ? 'var(--terracotta)' : 'var(--chartreuse)') + ';">' + (storeReadyCount(st.inventory) - lowStockCount) + '/' + (st.inventory || []).length + '</span>' +
            '<span class="body-sm">' + (lowStockCount > 0 ? lowStockCount + ' SKUs low/out — check Inventory' : 'All catalog SKUs stocked') + '</span>' +
          '</div>' +
        '</section>' +

        /* Quotes & Proposals Ledger */
        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<div class="stack-xs" style="gap:2px;">' +
              '<h2 class="title-lg">Quotes &amp; Proposals</h2>' +
              '<span class="body-sm">Prepare proposals with Gemini AI, email clients via Gmail, or convert into a Tax Invoice</span>' +
            '</div>' +
            '<div class="row-center" style="gap:8px;">' +
              '<button type="button" class="pill-btn pill-btn--sm" data-export-quotes>' + UI.icon('download', 13) + '<span>Export CSV (' + filteredQuotes.length + ')</span></button>' +
              '<button type="button" class="pill-btn pill-btn--sm is-active" data-open-ai-quote>' + UI.icon('spark', 13) + '<span>New AI Quote</span></button>' +
            '</div>' +
          '</div>' +

          '<div class="toolbar-row">' +
            '<div class="search-box" style="max-width:280px;">' +
              '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
              '<input id="qt-search" class="pill-input" type="search" placeholder="Search quote #, client, project..." value="' + UI.esc(viewState.quoteSearch) + '" />' +
            '</div>' +
            '<div class="segmented">' +
              ['all', 'Draft', 'Sent', 'Approved', 'Converted'].map(function (stOpt) {
                return '<button type="button" class="segmented__tab' + (viewState.quoteStatus === stOpt ? ' is-active' : '') + '" data-qt-status="' + stOpt + '">' + (stOpt === 'all' ? 'All' : stOpt) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +

          (filteredQuotes.length
            ? '<div class="table-wrap">' +
                '<table class="data-table">' +
                  '<thead>' +
                    '<tr>' +
                      '<th>Quote #</th>' +
                      '<th>Customer &amp; Site</th>' +
                      '<th>Scope / Project</th>' +
                      '<th>Valid Until</th>' +
                      '<th class="is-right">Total (QAR)</th>' +
                      '<th>Status</th>' +
                      '<th class="is-right">Action</th>' +
                    '</tr>' +
                  '</thead>' +
                  '<tbody>' + quoteRowsHtml + '</tbody>' +
                '</table>' +
              '</div>'
            : '<div class="empty-state"><div class="title-md">No quotes match your filter</div><p class="body-muted">Click "AI Quote / Invoice (Gemini)" to prepare a new QAR quotation automatically.</p></div>') +
        '</section>' +

        /* Invoice History Table */
        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<h2 class="title-lg">Tax Invoices &amp; AMC Ledger</h2>' +
            '<button type="button" class="pill-btn pill-btn--sm" data-export-invoices>' + UI.icon('download', 13) + '<span>Export CSV (' + filteredInvoices.length + ')</span></button>' +
          '</div>' +

          '<div class="toolbar-row">' +
            '<div class="toolbar-filters">' +
              '<div class="search-box" style="max-width:260px;">' +
                '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
                '<input id="inv-search" class="pill-input" type="search" placeholder="Search invoice #, client, plan..." value="' + UI.esc(viewState.invoiceSearch) + '" />' +
              '</div>' +
              '<select id="inv-status" class="select-input" style="width:auto;min-width:140px;">' +
                '<option value="all"' + (viewState.invoiceStatus === 'all' ? ' selected' : '') + '>All Statuses</option>' +
                '<option value="Paid"' + (viewState.invoiceStatus === 'Paid' ? ' selected' : '') + '>Paid</option>' +
                '<option value="Open"' + (viewState.invoiceStatus === 'Open' ? ' selected' : '') + '>Open</option>' +
              '</select>' +
            '</div>' +
            '<div class="segmented">' +
              '<button type="button" class="segmented__tab' + (viewState.invoiceScope === 'all' ? ' is-active' : '') + '" data-inv-scope="all">All Clients</button>' +
              '<button type="button" class="segmented__tab' + (viewState.invoiceScope === 'active' ? ' is-active' : '') + '" data-inv-scope="active">' + UI.esc(tenant.name) + '</button>' +
            '</div>' +
          '</div>' +

          (pagedInvoices.length
            ? '<div class="table-wrap">' +
                '<table class="data-table">' +
                  '<thead>' +
                    '<tr>' +
                      '<th>Invoice #</th>' +
                      '<th>Customer / Site</th>' +
                      '<th>Issued Date</th>' +
                      '<th>Category</th>' +
                      '<th class="is-right">Extras</th>' +
                      '<th class="is-right">Total</th>' +
                      '<th>Status</th>' +
                      '<th class="is-right">Receipt</th>' +
                    '</tr>' +
                  '</thead>' +
                  '<tbody>' + invoiceRowsHtml + '</tbody>' +
                '</table>' +
              '</div>' +
              UI.renderPagination(filteredInvoices.length, viewState.page, viewState.pageSize)
            : '<div class="empty-state"><div class="title-md">No invoices match your filter</div><p class="body-muted">Try switching to All Clients or clearing the search field.</p></div>') +
        '</section>' +

        /* Equal-Height Split Row: AMC Plan Estimator + Payment Profile */
        '<section class="split-2col">' +
          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<h2 class="title-lg">AMC Plan &amp; Seat Estimator</h2>' +
                '<span class="body-sm">Configure recurring Qatar maintenance contract tiers</span>' +
              '</div>' +
              '<div class="segmented">' +
                '<button type="button" class="segmented__tab' + (viewState.draftCycle === 'monthly' ? ' is-active' : '') + '" data-est-cycle="monthly">Monthly</button>' +
                '<button type="button" class="segmented__tab' + (viewState.draftCycle === 'annual' ? ' is-active' : '') + '" data-est-cycle="annual">Annual (−15%)</button>' +
              '</div>' +
            '</div>' +

            '<div class="grid-3" style="gap:12px;">' +
              PLAN_TIERS.map(function (t) {
                var selected = viewState.draftPlan === t.id;
                var rate = viewState.draftCycle === 'annual' ? Math.round(t.baseMonthly * 0.85) : t.baseMonthly;
                return (
                  '<button type="button" class="card-soil stack-xs" data-est-plan="' + t.id + '" style="text-align:left;padding:18px;border:1.5px solid ' + (selected ? 'var(--oxblood)' : 'transparent') + ';">' +
                    '<div class="row-between" style="align-items:center;">' +
                      '<span style="font-weight:700;font-size:15px;color:var(--soil);">' + t.id + '</span>' +
                      (tenant.plan === t.id ? '<span class="chip chip--chartreuse">Active</span>' : '') +
                    '</div>' +
                    '<div class="title-md tabular" style="color:var(--soil);">' + UI.formatMoney(rate) + '<span class="body-sm">/mo</span></div>' +
                    '<span class="body-sm mono">' + t.includedSeats + ' seats · ' + t.apiCap + '</span>' +
                  '</button>'
                );
              }).join('') +
            '</div>' +

            '<div class="card-soil stack-sm" style="padding:20px 24px;margin-top:auto;">' +
              '<div class="row-between" style="align-items:center;">' +
                '<label for="billing-seat-slider" style="font-weight:700;font-size:14.5px;color:var(--soil);">Licensed Operator Seats</label>' +
                '<span class="mono" style="font-weight:600;color:var(--oxblood);" id="billing-seat-readout">' + viewState.draftSeats + ' seats</span>' +
              '</div>' +
              '<input id="billing-seat-slider" class="rollout-slider" type="range" min="10" max="150" step="5" value="' + viewState.draftSeats + '" />' +
              '<div class="row-between" style="align-items:center;padding-top:10px;border-top:1px solid var(--border-subtle);">' +
                '<div class="stack-xs" style="gap:2px;">' +
                  '<span class="body-sm">Estimated monthly AMC total' + (estAnnualSavings > 0 ? ' · Saves ' + UI.formatMoney(estAnnualSavings) + '/yr' : '') + '</span>' +
                  '<span class="title-lg tabular" style="color:var(--soil);">' + UI.formatMoney(estMonthly) + '<span class="body-sm">/mo</span></span>' +
                '</div>' +
                UI.splitCta({ label: hasEstimateChange ? 'Commit Changes' : 'Current Plan', variant: 'chartreuse', size: 'sm', attrs: 'data-commit-estimate' + (hasEstimateChange ? '' : ' disabled') }) +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="surface surface-paper stack-md">' +
            '<div class="row-between" style="align-items:center;">' +
              '<h2 class="title-lg">Payment &amp; CR Profile</h2>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-open-card-modal>Update Method</button>' +
            '</div>' +

            '<div class="card-soil row-between" style="align-items:center;border:1px solid var(--border-subtle);">' +
              '<div class="stack-xs" style="gap:3px;">' +
                '<span class="caps-label">Primary Settlement Method</span>' +
                '<div style="font-weight:700;font-size:17px;">' + UI.esc(prof.cardBrand) + ' ending in <span class="mono">' + UI.esc(prof.cardLast4) + '</span></div>' +
                '<span class="body-sm mono">Expires ' + UI.esc(prof.cardExp) + ' · Auto-pay enabled</span>' +
              '</div>' +
              '<span class="chip chip--chartreuse">Verified</span>' +
            '</div>' +

            '<form id="billing-profile-form" class="stack-md" style="flex:1 1 auto;">' +
              '<div class="field-group">' +
                '<label for="bp-email" class="caps-label">Invoice &amp; Receipt Email</label>' +
                '<input id="bp-email" class="pill-input" type="email" required value="' + UI.esc(prof.billingEmail) + '" />' +
              '</div>' +
              '<div class="field-group">' +
                '<label for="bp-tax" class="caps-label">Qatar CR / Tax Identifier</label>' +
                '<input id="bp-tax" class="pill-input mono" type="text" value="' + UI.esc(prof.taxId) + '" />' +
              '</div>' +
              '<div class="row-between" style="align-items:center;margin-top:auto;padding-top:12px;border-top:1px solid var(--border-subtle);">' +
                '<span class="body-sm">Changes are logged to the immutable audit trail</span>' +
                UI.splitCta({ label: 'Save Profile', variant: 'chartreuse', size: 'sm', type: 'submit' }) +
              '</div>' +
            '</form>' +
          '</div>' +
        '</section>' +
      '</div>';

    /* Bindings */
    container.querySelectorAll('[data-open-ai-quote]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openAiQuoteBuilderModal({ docType: 'quote' });
      });
    });

    var manBtn = container.querySelector('[data-open-manual-quote]');
    if (manBtn) {
      manBtn.addEventListener('click', function () {
        openAiQuoteBuilderModal({ manualOnly: true, docType: 'quote' });
      });
    }

    var openPlanBtn = container.querySelector('[data-open-plan-modal]');
    if (openPlanBtn) openPlanBtn.addEventListener('click', function () { openChangePlanModal(tenant, prof); });

    var openCardBtn = container.querySelector('[data-open-card-modal]');
    if (openCardBtn) openCardBtn.addEventListener('click', function () { openPaymentMethodModal(tenant, prof); });

    var qtSearch = container.querySelector('#qt-search');
    if (qtSearch) {
      qtSearch.addEventListener('input', function () {
        viewState.quoteSearch = qtSearch.value;
        renderBilling(container);
        var next = container.querySelector('#qt-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    container.querySelectorAll('[data-qt-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.quoteStatus = btn.getAttribute('data-qt-status');
        renderBilling(container);
      });
    });

    container.querySelectorAll('[data-open-quote]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        openQuoteDrawer(el.getAttribute('data-open-quote'));
      });
    });

    var exportQtBtn = container.querySelector('[data-export-quotes]');
    if (exportQtBtn) {
      exportQtBtn.addEventListener('click', function () {
        var rows = filteredQuotes.map(function (q) {
          return [q.number, q.customerName, q.siteLocation, q.projectTitle, q.date, q.validUntil, q.totalQar, q.status, q.source];
        });
        UI.exportCsv('quotes.csv', ['quote_number', 'customer', 'location', 'project', 'date', 'valid_until', 'total_qar', 'status', 'source'], rows);
      });
    }

    container.querySelectorAll('[data-est-cycle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.draftCycle = btn.getAttribute('data-est-cycle');
        renderBilling(container);
      });
    });

    container.querySelectorAll('[data-est-plan]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.draftPlan = btn.getAttribute('data-est-plan');
        var tier = PLAN_TIERS.find(function (t) { return t.id === viewState.draftPlan; });
        if (tier && viewState.draftSeats < tier.includedSeats) viewState.draftSeats = tier.includedSeats;
        renderBilling(container);
      });
    });

    var seatSlider = container.querySelector('#billing-seat-slider');
    if (seatSlider) {
      seatSlider.addEventListener('input', function () {
        viewState.draftSeats = Number(seatSlider.value);
        renderBilling(container);
      });
    }

    var commitBtn = container.querySelector('[data-commit-estimate]');
    if (commitBtn) {
      commitBtn.addEventListener('click', function () {
        Store.changeTenantPlan(tenant.id, viewState.draftPlan, viewState.draftCycle, viewState.draftSeats);
        global.LoamApp.rerender();
        UI.toast('Updated AMC contract to ' + viewState.draftPlan + ' (' + viewState.draftSeats + ' seats)', 'chartreuse');
      });
    }

    var profileForm = container.querySelector('#billing-profile-form');
    if (profileForm) {
      profileForm.addEventListener('submit', function (e) {
        e.preventDefault();
        Store.updateBillingProfile(tenant.id, {
          billingEmail: profileForm.querySelector('#bp-email').value.trim(),
          taxId: profileForm.querySelector('#bp-tax').value.trim()
        });
        UI.toast('Saved billing profile for ' + tenant.name, 'chartreuse');
      });
    }

    var invSearch = container.querySelector('#inv-search');
    if (invSearch) {
      invSearch.addEventListener('input', function () {
        viewState.invoiceSearch = invSearch.value;
        viewState.page = 1;
        renderBilling(container);
        var next = container.querySelector('#inv-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    var invStatus = container.querySelector('#inv-status');
    if (invStatus) {
      invStatus.addEventListener('change', function () {
        viewState.invoiceStatus = invStatus.value;
        viewState.page = 1;
        renderBilling(container);
      });
    }

    container.querySelectorAll('[data-inv-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.invoiceScope = btn.getAttribute('data-inv-scope');
        viewState.page = 1;
        renderBilling(container);
      });
    });

    container.querySelectorAll('[data-open-invoice]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        openInvoiceDrawer(el.getAttribute('data-open-invoice'));
      });
    });

    container.querySelectorAll('[data-page-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.page = Math.max(1, Number(btn.getAttribute('data-page-nav')) || 1);
        renderBilling(container);
      });
    });

    var pageSizeSel = container.querySelector('[data-page-size]');
    if (pageSizeSel) {
      pageSizeSel.addEventListener('change', function () {
        viewState.pageSize = Number(pageSizeSel.value) || 6;
        viewState.page = 1;
        renderBilling(container);
      });
    }

    var exportBtn = container.querySelector('[data-export-invoices]');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var rows = filteredInvoices.map(function (inv) {
          var t = Store.getTenant(inv.tenantId);
          return [inv.number, inv.customerName || (t ? t.name : inv.tenantId), inv.date, inv.docKind || inv.plan, inv.overage, inv.amount, inv.status];
        });
        UI.exportCsv('invoices.csv', ['invoice_number', 'customer', 'date', 'category', 'overage_qar', 'total_qar', 'status'], rows);
      });
    }

    if (global.LoamApp && typeof global.LoamApp.consumePendingQuoteDraft === 'function') {
      var pending = global.LoamApp.consumePendingQuoteDraft();
      if (pending) {
        openAiQuoteBuilderModal(pending);
      }
    }
  }

  function storeReadyCount(inv) {
    return Array.isArray(inv) ? inv.length : 0;
  }

  global.LOAM_VIEWS.billing = renderBilling;
})(window);
