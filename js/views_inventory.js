/* ==========================================================================
   Comunello Qatar — Gate Hardware & Spares Inventory Management View (#/inventory)
   Salwa Road Store & mobile service van stock tracking, quick +/- adjustments,
   reorder threshold alerts, SKU CRUD modals, and RFC-4180 CSV export.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var CATEGORIES = [
    'Sliding Motors',
    'Swing Operators',
    'Boom Barriers',
    'Rising Bollards',
    'Control & Logic',
    'Safety & Sensors',
    'Access Control',
    'Hardware & Spares'
  ];

  var LOCATIONS = [
    'Salwa Road Store · Doha',
    'Lusail Van #1',
    'Wakrah Van #2'
  ];

  var viewState = {
    search: '',
    category: 'all',
    location: 'all',
    stockFilter: 'all',
    page: 1,
    pageSize: 10
  };

  function getStockStatus(item) {
    var qty = Number(item.qty) || 0;
    var minQty = Number(item.minQty) || 0;
    if (qty <= 0) return { key: 'out', label: 'Out of Stock', chip: 'chip--terracotta' };
    if (qty <= minQty) return { key: 'low', label: 'Low Stock', chip: 'chip--lilac' };
    return { key: 'ok', label: 'In Stock', chip: 'chip--chartreuse' };
  }

  function openSkuFormModal(existingItem, onDone) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var isEdit = Boolean(existingItem);
    var d = existingItem || {
      sku: '',
      name: '',
      category: CATEGORIES[0],
      location: LOCATIONS[0],
      qty: 4,
      minQty: 2,
      costQar: 1500,
      priceQar: 2400,
      supplier: 'Fratelli Comunello S.p.A.'
    };

    var catOpts = CATEGORIES.map(function (c) {
      return '<option value="' + UI.esc(c) + '"' + (d.category === c ? ' selected' : '') + '>' + UI.esc(c) + '</option>';
    }).join('');
    var locOpts = LOCATIONS.map(function (l) {
      return '<option value="' + UI.esc(l) + '"' + (d.location === l ? ' selected' : '') + '>' + UI.esc(l) + '</option>';
    }).join('');

    var html =
      '<form id="inv-sku-form" class="stack-md">' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="inv-sku" class="caps-label">SKU Code</label>' +
            '<input id="inv-sku" class="pill-input mono" type="text" required placeholder="COM-FORT-700" value="' + UI.esc(d.sku) + '" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="inv-cat" class="caps-label">Category</label>' +
            '<select id="inv-cat" class="select-input">' + catOpts + '</select>' +
          '</div>' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="inv-name" class="caps-label">Hardware Name &amp; Model</label>' +
          '<input id="inv-name" class="pill-input" type="text" required placeholder="Comunello Fort 700 24V Sliding Gate Motor Kit" value="' + UI.esc(d.name) + '" />' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="inv-loc" class="caps-label">Warehouse / Van</label>' +
            '<select id="inv-loc" class="select-input">' + locOpts + '</select>' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="inv-sup" class="caps-label">Supplier</label>' +
            '<input id="inv-sup" class="pill-input" type="text" required value="' + UI.esc(d.supplier) + '" />' +
          '</div>' +
        '</div>' +
        '<div class="grid-4">' +
          '<div class="field-group">' +
            '<label for="inv-qty" class="caps-label">On-Hand Qty</label>' +
            '<input id="inv-qty" class="pill-input mono" type="number" min="0" required value="' + UI.esc(d.qty) + '" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="inv-min" class="caps-label">Min Reorder</label>' +
            '<input id="inv-min" class="pill-input mono" type="number" min="0" required value="' + UI.esc(d.minQty) + '" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="inv-cost" class="caps-label">Cost (QAR)</label>' +
            '<input id="inv-cost" class="pill-input mono" type="number" min="0" required value="' + UI.esc(d.costQar) + '" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="inv-price" class="caps-label">Sell (QAR)</label>' +
            '<input id="inv-price" class="pill-input mono" type="number" min="0" required value="' + UI.esc(d.priceQar) + '" />' +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: isEdit ? 'Save SKU Changes' : 'Add to Inventory', variant: 'chartreuse', iconName: 'check', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: isEdit ? 'Edit Inventory SKU · ' + d.sku : 'Add Gate Hardware SKU', wide: true });
    if (!panel) return;

    var form = panel.querySelector('#inv-sku-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var payload = {
          sku: form.querySelector('#inv-sku').value.trim(),
          name: form.querySelector('#inv-name').value.trim(),
          category: form.querySelector('#inv-cat').value,
          location: form.querySelector('#inv-loc').value,
          supplier: form.querySelector('#inv-sup').value.trim(),
          qty: Number(form.querySelector('#inv-qty').value),
          minQty: Number(form.querySelector('#inv-min').value),
          costQar: Number(form.querySelector('#inv-cost').value),
          priceQar: Number(form.querySelector('#inv-price').value)
        };
        if (isEdit) {
          Store.updateInventoryItem(existingItem.id, payload);
          UI.toast('Updated ' + payload.sku + ' in Gate Inventory', 'chartreuse');
        } else {
          Store.addInventoryItem(payload);
          UI.toast('Added ' + payload.sku + ' to Gate Inventory', 'chartreuse');
        }
        UI.closeModal();
        if (typeof onDone === 'function') onDone();
      });
    }
  }

  function openAdjustStockModal(item, onDone) {
    var UI = global.LoamUI;
    var Store = global.LoamStore;
    var html =
      '<form id="inv-adjust-form" class="stack-md">' +
        '<div class="card-soil row-between" style="align-items:center;border:1px solid var(--hairline);">' +
          '<div class="stack-xs" style="gap:2px;">' +
            '<span class="mono" style="font-weight:700;color:var(--chartreuse);">' + UI.esc(item.sku) + '</span>' +
            '<span style="font-weight:600;">' + UI.esc(item.name) + '</span>' +
            '<span class="body-sm">' + UI.esc(item.location) + '</span>' +
          '</div>' +
          '<div class="stack-xs" style="text-align:right;">' +
            '<span class="caps-label">Current Stock</span>' +
            '<span class="title-lg mono">' + item.qty + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field-group">' +
            '<label for="adj-delta" class="caps-label">Quantity Change (+/-)</label>' +
            '<input id="adj-delta" class="pill-input mono" type="number" required value="-1" />' +
          '</div>' +
          '<div class="field-group">' +
            '<label for="adj-reason" class="caps-label">Job / PO Reference</label>' +
            '<input id="adj-reason" class="pill-input" type="text" required placeholder="e.g. Dispatched to Lusail Van #1" value="Technician field dispatch" />' +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Apply Stock Adjustment', variant: 'chartreuse', iconName: 'check', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, { title: 'Adjust Warehouse Stock' });
    if (!panel) return;
    var form = panel.querySelector('#inv-adjust-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var delta = Math.round(Number(form.querySelector('#adj-delta').value) || 0);
        var reason = form.querySelector('#adj-reason').value.trim();
        if (!delta) return;
        Store.adjustInventoryQty(item.id, delta, reason);
        UI.closeModal();
        UI.toast('Updated ' + item.sku + ' stock (' + (delta > 0 ? '+' : '') + delta + ')', 'chartreuse');
        if (typeof onDone === 'function') onDone();
      });
    }
  }

  function renderInventory(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var allItems = Array.isArray(st.inventory) ? st.inventory : [];

    var totalUnits = 0;
    var totalSellValue = 0;
    var totalCostValue = 0;
    var lowOrOutCount = 0;

    allItems.forEach(function (it) {
      var q = Number(it.qty) || 0;
      totalUnits += q;
      totalSellValue += q * (Number(it.priceQar) || 0);
      totalCostValue += q * (Number(it.costQar) || 0);
      if (q <= (Number(it.minQty) || 0)) lowOrOutCount += 1;
    });

    var filtered = allItems.filter(function (it) {
      if (viewState.category !== 'all' && it.category !== viewState.category) return false;
      if (viewState.location !== 'all' && it.location !== viewState.location) return false;
      var status = getStockStatus(it);
      if (viewState.stockFilter !== 'all' && status.key !== viewState.stockFilter) return false;
      if (viewState.search.trim()) {
        var q = viewState.search.trim().toLowerCase();
        var hay = (it.sku + ' ' + it.name + ' ' + it.category + ' ' + it.supplier + ' ' + it.location).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var totalPages = Math.max(1, Math.ceil(filtered.length / viewState.pageSize));
    if (viewState.page > totalPages) viewState.page = totalPages;
    var paged = filtered.slice((viewState.page - 1) * viewState.pageSize, viewState.page * viewState.pageSize);

    var rowsHtml = paged.map(function (it) {
      var status = getStockStatus(it);
      return (
        '<tr>' +
          '<td class="mono" style="font-weight:700;white-space:nowrap;">' + UI.esc(it.sku) + '</td>' +
          '<td>' +
            '<div style="font-weight:600;">' + UI.esc(it.name) + '</div>' +
            '<div class="body-sm">' + UI.esc(it.supplier) + ' · Updated ' + UI.esc(it.updatedAt) + '</div>' +
          '</td>' +
          '<td><span class="chip">' + UI.esc(it.category) + '</span></td>' +
          '<td class="body-sm">' + UI.esc(it.location) + '</td>' +
          '<td class="is-right tabular mono">' + UI.formatMoney(it.costQar) + '</td>' +
          '<td class="is-right tabular mono" style="font-weight:700;">' + UI.formatMoney(it.priceQar) + '</td>' +
          '<td class="is-right">' +
            '<div class="row-center" style="justify-content:flex-end;gap:6px;flex-wrap:nowrap;">' +
              '<button type="button" class="pill-btn pill-btn--sm" data-inv-step="-1" data-inv-id="' + UI.esc(it.id) + '" aria-label="Decrease stock">−1</button>' +
              '<span class="mono" style="min-width:44px;text-align:center;font-weight:700;">' + it.qty + ' <span class="body-sm">/' + it.minQty + '</span></span>' +
              '<button type="button" class="pill-btn pill-btn--sm" data-inv-step="1" data-inv-id="' + UI.esc(it.id) + '" aria-label="Increase stock">+1</button>' +
            '</div>' +
          '</td>' +
          '<td><span class="chip ' + status.chip + '">' + UI.esc(status.label) + '</span></td>' +
          '<td class="is-right" style="white-space:nowrap;">' +
            '<button type="button" class="pill-btn pill-btn--sm" data-inv-adjust="' + UI.esc(it.id) + '">Adjust</button> ' +
            '<button type="button" class="pill-btn pill-btn--sm" data-inv-edit="' + UI.esc(it.id) + '">Edit</button> ' +
            '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-inv-del="' + UI.esc(it.id) + '" aria-label="Delete SKU">×</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    container.innerHTML =
      '<div class="view-stack">' +
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Comunello Qatar Gate Inventory</h1>' +
              '<p class="body-muted measure">Real-time motors, boom barriers, hydraulic bollards, control boards, and field van spares across Doha Salwa Road Store and active Qatar dispatch vans.</p>' +
            '</div>' +
            '<div class="row-center" style="gap:10px;">' +
              (lowOrOutCount > 0
                ? '<button type="button" class="pill-btn" data-inv-restock-all>' + UI.icon('refresh', 14) + '<span>Restock Low (' + lowOrOutCount + ')</span></button>'
                : '') +
              '<button type="button" class="pill-btn" data-inv-export>' + UI.icon('download', 14) + '<span>Export CSV</span></button>' +
              UI.splitCta({ label: 'Add Hardware SKU', variant: 'chartreuse', iconName: 'plus', attrs: 'data-inv-add' }) +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="grid-4" aria-label="Inventory metrics">' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Catalog SKUs</span>' +
            '<span class="metric-value">' + allItems.length + '</span>' +
            '<span class="body-sm">Across ' + CATEGORIES.length + ' hardware lines</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Units on Hand</span>' +
            '<span class="metric-value">' + totalUnits + '</span>' +
            '<span class="body-sm">Salwa Store &amp; 2 field vans</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Stock Valuation</span>' +
            '<span class="metric-value" style="font-size:clamp(22px,1.9vw,30px);">' + UI.formatMoney(totalSellValue) + '</span>' +
            '<span class="body-sm">Cost basis: ' + UI.formatMoney(totalCostValue) + '</span>' +
          '</div>' +
          '<div class="metric-tile">' +
            '<span class="caps-label">Reorder Alerts</span>' +
            '<span class="metric-value" style="color:' + (lowOrOutCount > 0 ? 'var(--terracotta)' : 'var(--chartreuse)') + ';">' + lowOrOutCount + '</span>' +
            '<span class="body-sm">' + (lowOrOutCount > 0 ? 'At or below minimum threshold' : 'All SKUs above minimum') + '</span>' +
          '</div>' +
        '</section>' +

        '<section class="surface surface-paper stack-md">' +
          '<div class="toolbar-row">' +
            '<div class="toolbar-filters">' +
              '<div class="search-box" style="max-width:260px;">' +
                '<span class="search-box__icon">' + UI.icon('search', 14) + '</span>' +
                '<input id="inv-search" class="pill-input" type="search" placeholder="Search SKU, motor, supplier..." value="' + UI.esc(viewState.search) + '" />' +
              '</div>' +
              '<select id="inv-cat-filter" class="select-input" style="width:auto;min-width:165px;">' +
                '<option value="all"' + (viewState.category === 'all' ? ' selected' : '') + '>All Categories</option>' +
                CATEGORIES.map(function (c) {
                  return '<option value="' + UI.esc(c) + '"' + (viewState.category === c ? ' selected' : '') + '>' + UI.esc(c) + '</option>';
                }).join('') +
              '</select>' +
              '<select id="inv-loc-filter" class="select-input" style="width:auto;min-width:185px;">' +
                '<option value="all"' + (viewState.location === 'all' ? ' selected' : '') + '>All Warehouses / Vans</option>' +
                LOCATIONS.map(function (l) {
                  return '<option value="' + UI.esc(l) + '"' + (viewState.location === l ? ' selected' : '') + '>' + UI.esc(l) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<div class="segmented">' +
              [
                { id: 'all', label: 'All' },
                { id: 'ok', label: 'In Stock' },
                { id: 'low', label: 'Low' },
                { id: 'out', label: 'Out' }
              ].map(function (tab) {
                return '<button type="button" class="segmented__tab' + (viewState.stockFilter === tab.id ? ' is-active' : '') + '" data-inv-stock-tab="' + tab.id + '">' + tab.label + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +

          (paged.length
            ? '<div class="table-wrap">' +
                '<table class="data-table">' +
                  '<thead>' +
                    '<tr>' +
                      '<th>SKU</th>' +
                      '<th>Hardware / Spare Description</th>' +
                      '<th>Category</th>' +
                      '<th>Location</th>' +
                      '<th class="is-right">Cost</th>' +
                      '<th class="is-right">Sell (QAR)</th>' +
                      '<th class="is-right">Stock / Min</th>' +
                      '<th>Status</th>' +
                      '<th class="is-right">Actions</th>' +
                    '</tr>' +
                  '</thead>' +
                  '<tbody>' + rowsHtml + '</tbody>' +
                '</table>' +
              '</div>' +
              UI.renderPagination(filtered.length, viewState.page, viewState.pageSize)
            : '<div class="empty-state"><div class="title-md">No inventory SKUs match your filters</div><p class="body-muted">Reset category/location filters or add a new Comunello hardware SKU.</p></div>') +
        '</section>' +
      '</div>';

    var addBtn = container.querySelector('[data-inv-add]');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        openSkuFormModal(null, function () { global.LoamApp.rerender(); });
      });
    }

    var restockBtn = container.querySelector('[data-inv-restock-all]');
    if (restockBtn) {
      restockBtn.addEventListener('click', function () {
        var count = Store.restockLowInventory();
        global.LoamApp.rerender();
        UI.toast('Replenished ' + count + ' low/out-of-stock SKU(s) to safety buffer', 'chartreuse');
      });
    }

    var exportBtn = container.querySelector('[data-inv-export]');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var rows = filtered.map(function (it) {
          return [it.sku, it.name, it.category, it.location, it.qty, it.minQty, it.costQar, it.priceQar, it.supplier, it.updatedAt];
        });
        UI.exportCsv('comunello-qatar-inventory.csv', ['sku', 'name', 'category', 'location', 'qty', 'min_qty', 'cost_qar', 'sell_qar', 'supplier', 'updated_at'], rows);
      });
    }

    var searchEl = container.querySelector('#inv-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        viewState.search = searchEl.value;
        viewState.page = 1;
        renderInventory(container);
        var next = container.querySelector('#inv-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    var catSel = container.querySelector('#inv-cat-filter');
    if (catSel) {
      catSel.addEventListener('change', function () {
        viewState.category = catSel.value;
        viewState.page = 1;
        renderInventory(container);
      });
    }

    var locSel = container.querySelector('#inv-loc-filter');
    if (locSel) {
      locSel.addEventListener('change', function () {
        viewState.location = locSel.value;
        viewState.page = 1;
        renderInventory(container);
      });
    }

    container.querySelectorAll('[data-inv-stock-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.stockFilter = btn.getAttribute('data-inv-stock-tab');
        viewState.page = 1;
        renderInventory(container);
      });
    });

    container.querySelectorAll('[data-inv-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-inv-id');
        var delta = Number(btn.getAttribute('data-inv-step')) || 0;
        var item = Store.adjustInventoryQty(id, delta, delta > 0 ? 'Quick stock receipt' : 'Quick field issue');
        if (item) {
          global.LoamApp.rerender();
          UI.toast(item.sku + ' stock updated to ' + item.qty, 'chartreuse');
        }
      });
    });

    container.querySelectorAll('[data-inv-adjust]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-inv-adjust');
        var item = allItems.find(function (x) { return x.id === id; });
        if (item) openAdjustStockModal(item, function () { global.LoamApp.rerender(); });
      });
    });

    container.querySelectorAll('[data-inv-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-inv-edit');
        var item = allItems.find(function (x) { return x.id === id; });
        if (item) openSkuFormModal(item, function () { global.LoamApp.rerender(); });
      });
    });

    container.querySelectorAll('[data-inv-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-inv-del');
        var item = allItems.find(function (x) { return x.id === id; });
        if (!item) return;
        UI.openConfirmModal({
          title: 'Delete Inventory SKU',
          resourceName: item.sku,
          description: 'Remove "' + item.name + '" from the Comunello Qatar inventory ledger? This action is recorded in the audit log.',
          confirmLabel: 'Delete SKU',
          variant: 'terracotta',
          onConfirm: function () {
            Store.deleteInventoryItem(item.id);
            global.LoamApp.rerender();
            UI.toast('Deleted SKU ' + item.sku, 'terracotta');
          }
        });
      });
    });

    container.querySelectorAll('[data-page-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.page = Math.max(1, Number(btn.getAttribute('data-page-nav')) || 1);
        renderInventory(container);
      });
    });

    var pageSizeSel = container.querySelector('[data-page-size]');
    if (pageSizeSel) {
      pageSizeSel.addEventListener('change', function () {
        viewState.pageSize = Number(pageSizeSel.value) || 10;
        viewState.page = 1;
        renderInventory(container);
      });
    }
  }

  global.LOAM_VIEWS.inventory = renderInventory;
})(window);
