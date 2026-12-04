/* ==========================================================================
   Loam — View 3: Users & Access (RBAC)
   Member table with bulk actions, pending invitations with copyable invite
   link, custom role creator, and granular Read/Write/Admin/Billing matrix.
   ========================================================================== */

(function (global) {
  'use strict';

  global.LOAM_VIEWS = global.LOAM_VIEWS || {};

  var viewState = {
    tab: 'members',
    search: '',
    roleFilter: 'all',
    sortKey: 'name',
    sortDir: 'asc',
    selectedMemberIds: [],
    selectedRoleId: 'role_release_eng'
  };

  function openInviteModal() {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();

    var roleOpts = st.roles.map(function (r) {
      return '<option value="' + UI.esc(r.id) + '">' + UI.esc(r.name) + '</option>';
    }).join('');

    var html =
      '<form id="loam-invite-form" class="stack-md">' +
        '<p class="body-muted">Generate a signed, single-use invitation link scoped to <strong>' + UI.esc(tenant.name) + '</strong>.</p>' +
        '<div class="field-group">' +
          '<label for="inv-email" class="caps-label">Work Email Address</label>' +
          '<input id="inv-email" class="pill-input" type="email" required placeholder="alex.rivera@' + UI.esc(tenant.slug) + '.io" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="inv-role" class="caps-label">Assigned RBAC Role</label>' +
          '<select id="inv-role" class="select-input">' + roleOpts + '</select>' +
        '</div>' +
        '<div id="inv-link-box" style="display:none;" class="card-soil stack-xs">' +
          '<span class="caps-label" style="color:var(--chartreuse);">Signed Invitation Link Ready</span>' +
          '<div class="row-between" style="align-items:center;gap:10px;">' +
            '<code id="inv-link-code" class="mono" style="font-size:12px;word-break:break-all;color:var(--bone);"></code>' +
            '<button type="button" class="pill-btn pill-btn--sm" id="inv-copy-btn">' + UI.icon('copy', 13) + '<span>Copy Link</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Close</button>' +
          UI.splitCta({ label: 'Create Invite Link', variant: 'chartreuse', type: 'submit', attrs: 'id="inv-submit-btn"' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, {
      title: 'Invite Workspace Member',
      meta: tenant.name + ' · RBAC Assignment'
    });
    if (!panel) return;

    var form = panel.querySelector('#loam-invite-form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = form.querySelector('#inv-email').value.trim();
      var roleId = form.querySelector('#inv-role').value;
      if (!email) return;
      var inv = Store.inviteMember(email, roleId);
      var url = 'https://' + tenant.domain + '/accept-invite?token=' + inv.token;
      var box = panel.querySelector('#inv-link-box');
      var codeEl = panel.querySelector('#inv-link-code');
      var copyBtn = panel.querySelector('#inv-copy-btn');
      codeEl.textContent = url;
      box.style.display = 'flex';
      copyBtn.onclick = function () {
        UI.copyText(url, 'Invitation link copied to clipboard');
      };
      global.LoamApp.rerender();
      UI.toast('Invitation created for ' + inv.email + ' (audit logged)', 'chartreuse');
    });
  }

  function openCreateRoleModal() {
    var Store = global.LoamStore;
    var UI = global.LoamUI;

    var html =
      '<form id="loam-role-form" class="stack-md">' +
        '<div class="field-group">' +
          '<label for="role-name" class="caps-label">Custom Role Name</label>' +
          '<input id="role-name" class="pill-input" type="text" required placeholder="e.g. Support Auditor" />' +
        '</div>' +
        '<div class="field-group">' +
          '<label for="role-desc" class="caps-label">Policy Description</label>' +
          '<textarea id="role-desc" class="area-input" placeholder="Describe what modules and actions this role is authorized to perform..."></textarea>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;">' +
          '<span class="body-sm">Start with Read access enabled on all modules</span>' +
          '<button type="button" class="pill-btn pill-btn--sm is-active" id="role-write-seed" data-seed-write="false">Read-Only Seed</button>' +
        '</div>' +
        '<div class="row-between" style="align-items:center;padding-top:6px;">' +
          '<button type="button" class="pill-btn" data-close-modal>Cancel</button>' +
          UI.splitCta({ label: 'Create Custom Role', variant: 'chartreuse', type: 'submit' }) +
        '</div>' +
      '</form>';

    var panel = UI.openModal(html, {
      title: 'Create Custom RBAC Role',
      meta: 'Granular Permission Policy'
    });
    if (!panel) return;

    var seedBtn = panel.querySelector('#role-write-seed');
    seedBtn.addEventListener('click', function () {
      var cur = seedBtn.getAttribute('data-seed-write') === 'true';
      seedBtn.setAttribute('data-seed-write', cur ? 'false' : 'true');
      seedBtn.textContent = cur ? 'Read-Only Seed' : 'Read + Write Seed';
    });

    var form = panel.querySelector('#loam-role-form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = form.querySelector('#role-name').value.trim();
      if (!name) return;
      var created = Store.createRole({
        name: name,
        description: form.querySelector('#role-desc').value.trim(),
        defaultWrite: seedBtn.getAttribute('data-seed-write') === 'true'
      });
      viewState.tab = 'matrix';
      viewState.selectedRoleId = created.id;
      UI.closeModal();
      global.LoamApp.rerender();
      UI.toast('Created custom role "' + created.name + '" — configure permissions below', 'chartreuse');
    });
  }

  function renderRbac(container) {
    var Store = global.LoamStore;
    var UI = global.LoamUI;
    var st = Store.getState();
    var tenant = Store.getActiveTenant();
    var members = Store.getTenantMembers(tenant.id);
    var invites = Store.getTenantInvitations(tenant.id);

    /* Ensure selectedRoleId exists */
    if (!st.roles.some(function (r) { return r.id === viewState.selectedRoleId; })) {
      viewState.selectedRoleId = st.roles[0].id;
    }

    var bodyHtml = '';

    if (viewState.tab === 'members') {
      var filtered = members.filter(function (m) {
        if (viewState.roleFilter !== 'all' && m.roleId !== viewState.roleFilter) return false;
        if (viewState.search.trim()) {
          var q = viewState.search.trim().toLowerCase();
          var hay = (m.name + ' ' + m.email + ' ' + Store.getRole(m.roleId).name).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      filtered.sort(function (a, b) {
        var dir = viewState.sortDir === 'asc' ? 1 : -1;
        return String(a[viewState.sortKey] || '').localeCompare(String(b[viewState.sortKey] || '')) * dir;
      });

      viewState.selectedMemberIds = viewState.selectedMemberIds.filter(function (id) {
        return members.some(function (m) { return m.id === id; });
      });

      var allSel = filtered.length > 0 && filtered.every(function (m) {
        return viewState.selectedMemberIds.indexOf(m.id) !== -1;
      });

      var bulkRoleOptions = st.roles.map(function (r) {
        return '<option value="' + UI.esc(r.id) + '">' + UI.esc(r.name) + '</option>';
      }).join('');

      var bulkHtml = viewState.selectedMemberIds.length
        ? '<div class="bulk-bar">' +
            '<span style="font-weight:700;font-size:13px;">' + viewState.selectedMemberIds.length + ' member' + (viewState.selectedMemberIds.length === 1 ? '' : 's') + ' selected</span>' +
            '<div class="row-center" style="gap:8px;">' +
              '<select id="bulk-role-select" class="select-input select-input--sm" style="height:30px;width:auto;min-width:150px;font-size:12px;border-color:var(--soil-stroke);color:var(--soil);">' + bulkRoleOptions + '</select>' +
              '<button type="button" class="pill-btn" data-bulk-apply-role>Assign Role</button>' +
              '<button type="button" class="pill-btn" data-bulk-member-status="Suspended">Suspend</button>' +
              '<button type="button" class="pill-btn" data-bulk-member-status="Active">Activate</button>' +
              '<button type="button" class="pill-btn" data-bulk-clear-members>Clear</button>' +
            '</div>' +
          '</div>'
        : '';

      var rowsHtml = filtered.map(function (m) {
        var checked = viewState.selectedMemberIds.indexOf(m.id) !== -1;
        var roleSelect =
          '<select class="select-input select-input--sm" style="width:auto;min-width:175px;" data-member-role="' + UI.esc(m.id) + '">' +
            st.roles.map(function (r) {
              return '<option value="' + UI.esc(r.id) + '"' + (r.id === m.roleId ? ' selected' : '') + '>' + UI.esc(r.name) + '</option>';
            }).join('') +
          '</select>';

        return (
          '<tr class="' + (checked ? 'is-selected' : '') + '">' +
            '<td style="width:42px;">' +
              '<button type="button" class="o03-check' + (checked ? ' is-checked' : '') + '" role="checkbox" aria-checked="' + (checked ? 'true' : 'false') + '" data-select-member="' + UI.esc(m.id) + '">' +
                UI.icon('check', 13) +
              '</button>' +
            '</td>' +
            '<td>' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<span style="font-weight:700;font-size:15px;">' + UI.esc(m.name) + '</span>' +
                '<span class="body-sm mono">' + UI.esc(m.email) + '</span>' +
              '</div>' +
            '</td>' +
            '<td>' + roleSelect + '</td>' +
            '<td><span class="chip ' + (m.mfa ? 'chip--chartreuse' : 'chip--terracotta') + '">' + (m.mfa ? '2FA Verified' : 'No 2FA') + '</span></td>' +
            '<td><span class="chip ' + (m.status === 'Active' ? 'chip--moss' : 'chip--terracotta') + '">' + UI.esc(m.status) + '</span></td>' +
            '<td class="is-right body-sm tabular">' + UI.esc(m.lastActive) + '</td>' +
          '</tr>'
        );
      }).join('');

      bodyHtml =
        '<div class="stack-md">' +
          '<div class="toolbar-row">' +
            '<div class="toolbar-filters">' +
              '<div class="search-box">' +
                '<span class="search-box__icon">' + UI.icon('search', 15) + '</span>' +
                '<input id="member-search" class="pill-input" type="search" placeholder="Filter by member name or email..." value="' + UI.esc(viewState.search) + '" />' +
              '</div>' +
              '<select id="member-role-filter" class="select-input" style="width:auto;min-width:180px;">' +
                '<option value="all">All Roles (' + st.roles.length + ')</option>' +
                st.roles.map(function (r) {
                  return '<option value="' + UI.esc(r.id) + '"' + (viewState.roleFilter === r.id ? ' selected' : '') + '>' + UI.esc(r.name) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            '<span class="body-sm tabular">' + filtered.length + ' of ' + members.length + ' seats</span>' +
          '</div>' +
          bulkHtml +
          (filtered.length
            ? '<div class="table-wrap">' +
                '<table class="data-table">' +
                  '<thead>' +
                    '<tr>' +
                      '<th style="width:42px;">' +
                        '<button type="button" class="o03-check' + (allSel ? ' is-checked' : '') + '" role="checkbox" aria-checked="' + (allSel ? 'true' : 'false') + '" data-select-all-members>' +
                          UI.icon('check', 13) +
                        '</button>' +
                      '</th>' +
                      '<th><button type="button" class="sort-btn is-sorted" data-sort-members="name">Member</button></th>' +
                      '<th>Assigned Role</th>' +
                      '<th>MFA Posture</th>' +
                      '<th><button type="button" class="sort-btn" data-sort-members="status">Status</button></th>' +
                      '<th class="is-right">Last Active</th>' +
                    '</tr>' +
                  '</thead>' +
                  '<tbody>' + rowsHtml + '</tbody>' +
                '</table>' +
              '</div>'
            : '<div class="empty-state"><div class="body-muted">No members matched your filter criteria.</div></div>') +
        '</div>';
    } else if (viewState.tab === 'invites') {
      bodyHtml = invites.length
        ? '<div class="dense-list">' + invites.map(function (inv) {
            var role = Store.getRole(inv.roleId);
            var url = 'https://' + tenant.domain + '/accept-invite?token=' + inv.token;
            return (
              '<div class="dense-row">' +
                '<span class="chip chip--lilac">' + UI.esc(role.name) + '</span>' +
                '<div class="stack-xs" style="gap:2px;min-width:0;">' +
                  '<div class="body-text" style="font-weight:700;">' + UI.esc(inv.email) + '</div>' +
                  '<div class="body-sm">Invited by ' + UI.esc(inv.invitedBy) + ' on ' + UI.esc(inv.sentAt) + ' · Expires ' + UI.esc(inv.expiresAt) + ' · <span class="mono">' + UI.esc(inv.token) + '</span></div>' +
                '</div>' +
                '<div class="row-center" style="gap:8px;">' +
                  '<button type="button" class="pill-btn pill-btn--sm" data-copy-invite="' + UI.esc(url) + '">' + UI.icon('copy', 13) + '<span>Copy Link</span></button>' +
                  '<button type="button" class="pill-btn pill-btn--sm" data-accept-invite="' + UI.esc(inv.id) + '">Simulate Accept</button>' +
                  '<button type="button" class="pill-btn pill-btn--sm pill-btn--danger" data-revoke-invite="' + UI.esc(inv.id) + '">Revoke</button>' +
                '</div>' +
              '</div>'
            );
          }).join('') + '</div>'
        : '<div class="empty-state">' +
            '<div class="title-md">No pending invitations</div>' +
            '<p class="body-muted">Invite a teammate with an explicit RBAC role and copyable onboarding link.</p>' +
            UI.splitCta({ label: 'Invite Member', variant: 'chartreuse', size: 'sm', attrs: 'data-open-invite' }) +
          '</div>';
    } else {
      /* Granular Permission Matrix Tab */
      var activeRole = Store.getRole(viewState.selectedRoleId);
      var assignedCount = st.members.filter(function (m) { return m.roleId === activeRole.id; }).length;

      var rolePills = st.roles.map(function (r) {
        var act = r.id === activeRole.id ? ' is-active' : '';
        return '<button type="button" class="pill-btn' + act + '" data-select-role="' + UI.esc(r.id) + '">' + UI.esc(r.name) + '</button>';
      }).join('');

      var matrixRows = Store.RBAC_MODULES.map(function (mod) {
        var modPerms = (activeRole.permissions && activeRole.permissions[mod.id]) || {};
        var cells = Store.RBAC_ACTIONS.map(function (act) {
          var allowed = !!modPerms[act];
          return (
            '<td class="perm-col">' +
              '<button type="button" class="o03-check' + (allowed ? ' is-checked' : '') + '" role="checkbox" aria-checked="' + (allowed ? 'true' : 'false') + '" aria-label="' + UI.esc(activeRole.name + ' ' + mod.label + ' ' + act) + '" data-toggle-perm="' + UI.esc(mod.id + ':' + act) + '">' +
                UI.icon('check', 13) +
              '</button>' +
            '</td>'
          );
        }).join('');

        return (
          '<tr>' +
            '<td>' +
              '<div class="stack-xs" style="gap:2px;">' +
                '<span style="font-weight:700;font-size:15px;">' + UI.esc(mod.label) + '</span>' +
                '<span class="body-sm">' + UI.esc(mod.desc) + '</span>' +
              '</div>' +
            '</td>' +
            cells +
          '</tr>'
        );
      }).join('');

      bodyHtml =
        '<div class="stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<div class="row-center" style="gap:8px;">' + rolePills + '</div>' +
            '<button type="button" class="pill-btn" data-open-create-role>' + UI.icon('plus', 14) + '<span>New Custom Role</span></button>' +
          '</div>' +

          '<div class="card-soil row-between" style="align-items:center;">' +
            '<div class="stack-xs">' +
              '<div class="row-center" style="gap:10px;">' +
                '<h3 class="title-md">' + UI.esc(activeRole.name) + '</h3>' +
                '<span class="chip ' + (activeRole.system ? 'chip--lilac' : 'chip--chartreuse') + '">' + (activeRole.system ? 'Built-in Role' : 'Custom Role') + '</span>' +
              '</div>' +
              '<p class="body-sm">' + UI.esc(activeRole.description) + '</p>' +
            '</div>' +
            '<span class="body-sm tabular">' + assignedCount + ' assigned seat(s) globally</span>' +
          '</div>' +

          '<div class="table-wrap">' +
            '<table class="data-table rbac-matrix-table">' +
              '<thead>' +
                '<tr>' +
                  '<th>Workspace Module</th>' +
                  '<th class="perm-col">Read</th>' +
                  '<th class="perm-col">Write</th>' +
                  '<th class="perm-col">Admin</th>' +
                  '<th class="perm-col">Billing</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' + matrixRows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>';
    }

    container.innerHTML =
      '<div class="view-stack">' +
        '<section class="surface surface-moss">' +
          '<div class="row-between" style="align-items:flex-end;">' +
            '<div class="stack-sm">' +
              '<h1 class="display-h1">Users &amp; Access</h1>' +
              '<p class="body-muted measure">Manage workspace members, signed invitation links, custom role definitions, and module-level Read / Write / Admin / Billing permissions.</p>' +
            '</div>' +
            '<div class="row-center">' +
              UI.splitCta({ label: 'Invite Member', variant: 'chartreuse', iconName: 'plus', attrs: 'data-open-invite' }) +
              '<button type="button" class="pill-btn" data-open-create-role>Create Role</button>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="surface surface-paper stack-md">' +
          '<div class="row-between" style="align-items:center;">' +
            '<div class="segmented" role="tablist">' +
              '<button type="button" class="segmented__tab' + (viewState.tab === 'members' ? ' is-active' : '') + '" data-rbac-tab="members">Members (' + members.length + ')</button>' +
              '<button type="button" class="segmented__tab' + (viewState.tab === 'invites' ? ' is-active' : '') + '" data-rbac-tab="invites">Pending Invites (' + invites.length + ')</button>' +
              '<button type="button" class="segmented__tab' + (viewState.tab === 'matrix' ? ' is-active' : '') + '" data-rbac-tab="matrix">Role Permission Matrix (' + st.roles.length + ')</button>' +
            '</div>' +
            '<span class="body-sm">Every role or permission change writes a JSON diff to the Audit Log.</span>' +
          '</div>' +
          bodyHtml +
        '</section>' +
      '</div>';

    /* Bindings */
    container.querySelectorAll('[data-open-invite]').forEach(function (btn) {
      btn.addEventListener('click', openInviteModal);
    });
    container.querySelectorAll('[data-open-create-role]').forEach(function (btn) {
      btn.addEventListener('click', openCreateRoleModal);
    });
    container.querySelectorAll('[data-rbac-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.tab = btn.getAttribute('data-rbac-tab');
        renderRbac(container);
      });
    });

    /* Members Tab events */
    var mSearch = container.querySelector('#member-search');
    if (mSearch) {
      mSearch.addEventListener('input', function () {
        viewState.search = mSearch.value;
        renderRbac(container);
        var next = container.querySelector('#member-search');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }

    var mRoleFilter = container.querySelector('#member-role-filter');
    if (mRoleFilter) {
      mRoleFilter.addEventListener('change', function () {
        viewState.roleFilter = mRoleFilter.value;
        renderRbac(container);
      });
    }

    container.querySelectorAll('[data-sort-members]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-sort-members');
        if (viewState.sortKey === key) viewState.sortDir = viewState.sortDir === 'asc' ? 'desc' : 'asc';
        else { viewState.sortKey = key; viewState.sortDir = 'asc'; }
        renderRbac(container);
      });
    });

    var selAll = container.querySelector('[data-select-all-members]');
    if (selAll) {
      selAll.addEventListener('click', function () {
        var visible = Store.getTenantMembers(tenant.id).filter(function (m) {
          if (viewState.roleFilter !== 'all' && m.roleId !== viewState.roleFilter) return false;
          if (viewState.search.trim()) {
            var q = viewState.search.trim().toLowerCase();
            if ((m.name + ' ' + m.email).toLowerCase().indexOf(q) === -1) return false;
          }
          return true;
        });
        if (viewState.selectedMemberIds.length === visible.length) viewState.selectedMemberIds = [];
        else viewState.selectedMemberIds = visible.map(function (m) { return m.id; });
        renderRbac(container);
      });
    }

    container.querySelectorAll('[data-select-member]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-select-member');
        var idx = viewState.selectedMemberIds.indexOf(id);
        if (idx === -1) viewState.selectedMemberIds.push(id);
        else viewState.selectedMemberIds.splice(idx, 1);
        renderRbac(container);
      });
    });

    container.querySelectorAll('[data-member-role]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var mid = sel.getAttribute('data-member-role');
        Store.updateMemberRole(mid, sel.value);
        global.LoamApp.rerender();
        UI.toast('Member role updated and logged to Audit Log', 'chartreuse');
      });
    });

    var bulkApplyRole = container.querySelector('[data-bulk-apply-role]');
    if (bulkApplyRole) {
      bulkApplyRole.addEventListener('click', function () {
        var roleId = container.querySelector('#bulk-role-select').value;
        var count = Store.bulkUpdateMembers(viewState.selectedMemberIds.slice(), { roleId: roleId });
        viewState.selectedMemberIds = [];
        global.LoamApp.rerender();
        UI.toast('Assigned role to ' + count + ' member(s)', 'chartreuse');
      });
    }

    container.querySelectorAll('[data-bulk-member-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var status = btn.getAttribute('data-bulk-member-status');
        var count = Store.bulkUpdateMembers(viewState.selectedMemberIds.slice(), { status: status });
        viewState.selectedMemberIds = [];
        global.LoamApp.rerender();
        UI.toast('Updated ' + count + ' member(s) to ' + status, 'chartreuse');
      });
    });

    var bulkClear = container.querySelector('[data-bulk-clear-members]');
    if (bulkClear) {
      bulkClear.addEventListener('click', function () {
        viewState.selectedMemberIds = [];
        renderRbac(container);
      });
    }

    /* Invites Tab events */
    container.querySelectorAll('[data-copy-invite]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        UI.copyText(btn.getAttribute('data-copy-invite'), 'Signed invitation link copied');
      });
    });

    container.querySelectorAll('[data-accept-invite]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = Store.acceptInvitationDemo(btn.getAttribute('data-accept-invite'));
        if (m) {
          viewState.tab = 'members';
          global.LoamApp.rerender();
          UI.toast(m.name + ' joined ' + tenant.name + ' (audit logged)', 'chartreuse');
        }
      });
    });

    container.querySelectorAll('[data-revoke-invite]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.revokeInvitation(btn.getAttribute('data-revoke-invite'));
        global.LoamApp.rerender();
        UI.toast('Invitation revoked and recorded in Audit Log', 'terracotta');
      });
    });

    /* Matrix Tab events */
    container.querySelectorAll('[data-select-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        viewState.selectedRoleId = btn.getAttribute('data-select-role');
        renderRbac(container);
      });
    });

    container.querySelectorAll('[data-toggle-perm]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var parts = btn.getAttribute('data-toggle-perm').split(':');
        Store.toggleRolePermission(viewState.selectedRoleId, parts[0], parts[1]);
        global.LoamApp.rerender();
        UI.toast('Permission updated (' + parts[0] + ' · ' + parts[1].toUpperCase() + ') — recorded in Audit Log', 'chartreuse');
      });
    });
  }

  global.LOAM_VIEWS.rbac = renderRbac;
})(window);
