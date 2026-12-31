/* ============================================================
   app.js — الواجهة: التبويبات، الرسم، اللوحات، الأحداث
   القاعدة: الواجهة ما تحسب شي؛ كل رقم يمرّ من Calc
   ============================================================ */
(function () {
    'use strict';

    var state;
    var ui = {
        tab: 'materials',
        matFilter: 'all',
        sheet: null,
        editingId: null,
        calibMode: 'yield',
        pricing: {},
        sheetPriceMode: 'yield'
    };
    var els = {};

    /* ---------------- أدوات العرض ---------------- */
    function fmt(n, maxDec) {
        var v = typeof n === 'string' ? parseFloat(Calc.normalizeDigits(n)) : n;
        if (v === null || v === undefined || !isFinite(v)) return '—';
        var d = maxDec === undefined ? 2 : maxDec;
        var rounded = Math.abs(v) >= 1000 ? Number(v.toFixed(0)) : Number(v.toFixed(d));
        var parts = String(rounded).split('.');
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return parts.join('.');
    }

    function money(n, maxDec) {
        if (n === null || n === undefined || !isFinite(n)) return '—';
        return fmt(n, maxDec) + ' ' + currency();
    }

    function currency() { return (state.settings && state.settings.currency) || 'ج.س'; }

    // ١ مادة · ٣ مواد · ١١ مادة
    function matWord(n) {
        if (n === 1) return 'مادة';
        return (n >= 3 && n <= 10) ? 'مواد' : 'مادة';
    }

    function dayWord(n) {
        if (n === 1) return 'يوم';
        if (n === 2) return 'يومين';
        return (n >= 3 && n <= 10) ? 'أيام' : 'يوم';
    }

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined && text !== null) n.textContent = String(text);
        return n;
    }

    function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

    var toastTimer = null;
    function toast(msg) {
        els.toast.textContent = msg;
        els.toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 2600);
    }

    function save() {
        var r = Store.save(state);
        if (!r.ok) renderAlerts();
        return r;
    }

    function materialsById() {
        var map = {};
        state.materials.forEach(function (m) { map[m.id] = m; });
        return map;
    }

    function activeMaterials() {
        return state.materials.filter(function (m) { return !m.archived; });
    }

    function findRecipe(id) {
        for (var i = 0; i < state.recipes.length; i++) if (state.recipes[i].id === id) return state.recipes[i];
        return null;
    }

    function findMaterial(id) {
        for (var i = 0; i < state.materials.length; i++) if (state.materials[i].id === id) return state.materials[i];
        return null;
    }

    function daysAgo(iso) {
        if (!iso) return null;
        var t = Date.parse(iso);
        if (!isFinite(t)) return null;
        return Math.floor((Date.now() - t) / 86400000);
    }

    /* ---------------- التنبيهات ---------------- */
    function renderAlerts() {
        var box = els.alerts;
        clear(box);
        var st = Store.stats(state);

        if (Store.mode() === 'memory') {
            var a = el('div', 'alert bad');
            a.appendChild(el('span', null, 'المتصفح منع الحفظ الدائم — أي تعديل يضيع لو أغلقتِ الصفحة. صدّري نسخة احتياطية.'));
            var b = el('button', 'btn small', 'تصدير');
            b.setAttribute('data-action', 'backup-open');
            a.appendChild(b);
            box.appendChild(a);
        }

        if (st.missing > 0) {
            var a2 = el('div', 'alert warn');
            a2.appendChild(el('span', null, 'محتاجة تحدد سعر ' + fmt(st.missing, 0) + ' ' + matWord(st.missing) + ' قبل ما يطلع أي رقم صحيح.'));
            var b2 = el('button', 'btn small', 'عرضها');
            b2.setAttribute('data-action', 'filter-missing');
            a2.appendChild(b2);
            box.appendChild(a2);
        }

        if (st.stale > 0) {
            var a3 = el('div', 'alert warn');
            a3.appendChild(el('span', null, fmt(st.stale, 0) + ' سعر قديم (أكثر من ' + state.settings.priceWarnDays + ' يوم). السوق يتحرك، فحدّثيها.'));
            var b3 = el('button', 'btn small', 'تحديث');
            b3.setAttribute('data-action', 'bulk-open');
            a3.appendChild(b3);
            box.appendChild(a3);
        }

        var uncalibrated = activeMaterials().filter(function (m) {
            return m.kind !== 'count' && !(m.calib && m.calib.calibratedAt);
        });
        if (uncalibrated.length > 0) {
            var a4 = el('div', 'alert info');
            a4.appendChild(el('span', null, 'معايرة ' + fmt(uncalibrated.length, 0) + ' ' + matWord(uncalibrated.length) + ' تقديرية (±٢٥٪). عايري كباية واحدة مرة واحدة وكل الوصفات تتصحح.'));
            var b4 = el('button', 'btn small', 'معايرة');
            b4.setAttribute('data-action', 'calibrate-start');
            a4.appendChild(b4);
            box.appendChild(a4);
        }

        var lastExport = daysAgo(state.settings.lastExportAt);
        if (lastExport === null || lastExport >= 7) {
            var a5 = el('div', 'alert info');
            a5.appendChild(el('span', null, lastExport === null
                ? 'ما في نسخة احتياطية محفوظة بعد. سفاري يمسح بيانات الموقع بعد ٧ أيام بلا استخدام.'
                : 'آخر نسخة احتياطية قبل ' + fmt(lastExport, 0) + ' ' + dayWord(lastExport) + '.'));
            var b5 = el('button', 'btn small', 'نسخة');
            b5.setAttribute('data-action', 'backup-open');
            a5.appendChild(b5);
            box.appendChild(a5);
        }

        if (state.settings.installHintDismissed !== true && isIOS() && !isStandalone()) {
            var a6 = el('div', 'alert info');
            a6.appendChild(el('span', null, 'للحفظ الدائم على الآيفون: زر المشاركة ⤴ ثم «إضافة إلى الشاشة الرئيسية». التطبيق المثبّت ما يُمسح تخزينه.'));
            var b6 = el('button', 'btn small', 'تم');
            b6.setAttribute('data-action', 'install-dismiss');
            a6.appendChild(b6);
            box.appendChild(a6);
        }
    }

    function isIOS() {
        var ua = navigator.userAgent || '';
        return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }

    function isStandalone() {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
            navigator.standalone === true;
    }

    /* ---------------- التبويبات ---------------- */
    function setTab(tab) {
        ui.tab = tab;
        ['materials', 'recipes', 'pricing'].forEach(function (t) {
            var panel = document.getElementById('panel-' + t);
            var btn = document.getElementById('tab-' + t);
            if (panel) panel.hidden = (t !== tab);
            if (btn) btn.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        });
        if (tab === 'materials') renderMaterials();
        if (tab === 'recipes') renderRecipes();
        if (tab === 'pricing') renderPricing();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    /* ============================================================
       تبويب ١: المواد الخام
       ============================================================ */
    function renderMaterials() {
        var list = els.materialsList;
        clear(list);

        var seg = el('div', 'seg');
        [['all', 'الكل'], ['missing', 'بلا سعر'], ['stale', 'أسعار قديمة']].forEach(function (f) {
            var b = el('button', 'btn small', f[1]);
            b.setAttribute('data-action', 'mat-filter');
            b.setAttribute('data-filter', f[0]);
            b.setAttribute('aria-pressed', ui.matFilter === f[0] ? 'true' : 'false');
            seg.appendChild(b);
        });
        list.appendChild(seg);

        var items = activeMaterials();
        if (ui.matFilter === 'missing') {
            items = items.filter(function (m) {
                var p = Calc.parseNumber(m.pack.price);
                return !p.ok || p.value <= 0;
            });
        } else if (ui.matFilter === 'stale') {
            items = items.filter(function (m) {
                var d = daysAgo(m.priceUpdatedAt);
                return d !== null && d > state.settings.priceWarnDays;
            });
        }

        if (!items.length) {
            list.appendChild(el('div', 'empty', 'ما في مواد في هذا الفلتر.'));
        }

        items.forEach(function (m) {
            list.appendChild(materialCard(m));
        });

        var archived = state.materials.filter(function (m) { return m.archived; });
        if (archived.length) {
            var t = el('div', 'section-title');
            t.appendChild(el('span', null, 'مؤرشفة (' + archived.length + ')'));
            list.appendChild(t);
            archived.forEach(function (m) {
                var row = el('div', 'mat-item');
                var top = el('div', 'mat-top');
                top.appendChild(el('div', 'mat-name', m.name));
                var b = el('button', 'btn small', 'استرجاع');
                b.setAttribute('data-action', 'material-restore');
                b.setAttribute('data-id', m.id);
                top.appendChild(b);
                row.appendChild(top);
                list.appendChild(row);
            });
        }
    }

    function materialCard(m) {
        var card = el('div', 'mat-item');
        var top = el('div', 'mat-top');

        var left = el('div');
        left.appendChild(el('div', 'mat-name', m.name));
        var qtyText = (m.pack.qty || '') + ' ' + (m.pack.unit || '');
        var packText = m.pack.label || qtyText;
        if (m.pack.label && m.pack.label.indexOf(String(m.pack.qty)) === -1) packText = m.pack.label + ' · ' + qtyText;
        left.appendChild(el('div', 'mat-sub', packText));
        top.appendChild(left);

        var prices = Calc.materialPrices(m);
        var badge;
        if (!prices.ok) {
            badge = el('span', 'badge missing', 'بلا سعر');
        } else if (m.calib && m.calib.calibratedAt) {
            badge = el('span', 'badge ok', 'معايَرة');
        } else if (m.kind !== 'count') {
            badge = el('span', 'badge est', 'تقديري ±٢٥٪');
        } else {
            badge = el('span', 'badge', 'حبات');
        }
        top.appendChild(badge);
        if (m.priceSource === 'approx' && prices.ok) {
            var approx = el('span', 'badge est', 'سعر تقريبي');
            top.appendChild(approx);
        }
        card.appendChild(top);

        if (!prices.ok) {
            card.appendChild(el('div', 'kv-note', prices.reason));
        } else {
            var chips = el('div', 'mat-prices');
            function chip(label, value) {
                var c = el('span', 'price-chip');
                c.appendChild(document.createTextNode(label + ' '));
                var b = el('b');
                b.appendChild(el('bdi', null, value));
                c.appendChild(b);
                chips.appendChild(c);
            }
            if (m.kind === 'count') {
                chip('الحبة', money(prices.pricePerPiece, 2));
            } else {
                chip('الكباية', money(prices.cupPrice, 2));
                chip('الملعقة', money(prices.spoonPrice, 2));
                chip(m.kind === 'volume' ? 'المل' : 'الجرام', money(prices.pricePerBase, 3));
            }
            card.appendChild(chips);

            if (m.kind !== 'count' && prices.cupsPerKilo) {
                card.appendChild(el('div', 'kv-note',
                    'الكباية ≈ ' + fmt(prices.perCup, 1) + (m.kind === 'volume' ? ' مل' : ' جم') +
                    ' · ' + fmt(prices.cupsPerKilo, 2) + ' كباية في ال' + (m.kind === 'volume' ? 'لتر' : 'كيلو')));
            }
            if (prices.warning) card.appendChild(el('div', 'field-error', prices.warning));
        }

        var days = daysAgo(m.priceUpdatedAt);
        if (days !== null && days > state.settings.priceWarnDays) {
            card.appendChild(el('div', 'field-error', 'السعر عمره ' + fmt(days, 0) + ' يوم — راجعيه'));
        }

        var actions = el('div', 'mat-actions');
        var edit = el('button', 'btn small', 'تعديل');
        edit.setAttribute('data-action', 'material-edit');
        edit.setAttribute('data-id', m.id);
        actions.appendChild(edit);
        var calib = el('button', 'btn small', 'معايرة');
        calib.setAttribute('data-action', 'material-calibrate');
        calib.setAttribute('data-id', m.id);
        if (m.kind !== 'count') actions.appendChild(calib);
        card.appendChild(actions);

        return card;
    }

    /* ---------------- لوحة تحرير مادة ---------------- */
    function openMaterialSheet(id, opts) {
        ui.sheet = 'material';
        ui.editingId = id || null;
        var m = id ? findMaterial(id) : null;
        var isNew = !m;
        if (isNew) {
            m = {
                id: Store.uid('m'),
                name: '',
                kind: 'weight',
                pack: { label: '', price: '', qty: '1', unit: 'كجم' },
                calib: { mode: 'yield', cupsPerKilo: '', perCup: null, calibratedAt: null },
                spoonBase: '',
                priceUpdatedAt: null,
                priceHistory: [],
                archived: false
            };
        }
        ui.calibMode = (m.calib && m.calib.mode) || 'yield';
        if (opts && opts.focusCalib) ui.calibMode = 'yield';

        els.sheetTitle.textContent = isNew ? 'مادة جديدة' : 'تعديل: ' + m.name;
        var body = els.sheetBody;
        clear(body);

        body.appendChild(fieldText('اسم المادة', 'f-name', m.name, 'مثال: دقيق أبيض'));

        // النوع
        var kindField = el('div', 'field');
        kindField.appendChild(el('label', null, 'نوع المادة'));
        var kindSel = el('select');
        kindSel.id = 'f-kind';
        [['weight', 'وزن (كيلو/جم)'], ['volume', 'سائل (لتر/مل)'], ['count', 'حبات (بيض، طبق)']].forEach(function (k) {
            var o = el('option', null, k[1]);
            o.value = k[0];
            if (m.kind === k[0]) o.selected = true;
            kindSel.appendChild(o);
        });
        kindField.appendChild(kindSel);
        body.appendChild(kindField);

        body.appendChild(fieldText('العبوة كما تُشترى (وصف)', 'f-packlabel', m.pack.label || '', 'مثال: جوال ٥٠ كجم، جركانة ١٧ لتر، طبق ٣٠ حبة'));

        var grid = el('div', 'two-col');
        grid.appendChild(fieldText('سعر العبوة (' + currency() + ')', 'f-price', m.pack.price, 'سعر السوق اليوم', 'decimal'));
        grid.appendChild(fieldText('كمية العبوة', 'f-qty', m.pack.qty, '', 'decimal'));
        body.appendChild(grid);

        var unitField = el('div', 'field');
        unitField.appendChild(el('label', null, 'وحدة العبوة'));
        var unitSel = el('select');
        unitSel.id = 'f-unit';
        ['كجم', 'جم', 'لتر', 'مل', 'حبة'].forEach(function (u) {
            var o = el('option', null, u);
            o.value = u;
            if (m.pack.unit === u) o.selected = true;
            unitSel.appendChild(o);
        });
        unitField.appendChild(unitSel);
        body.appendChild(unitField);

        // المعايرة
        var calibWrap = el('div', 'field');
        calibWrap.appendChild(el('label', null, 'المعايرة: كم كباية في الكيلو/اللتر؟'));
        var seg = el('div', 'seg');
        [['yield', 'بالعدّ (أدق)'], ['density', 'بوزن الكباية']].forEach(function (o) {
            var b = el('button', 'btn small', o[1]);
            b.type = 'button';
            b.setAttribute('data-action', 'calib-mode');
            b.setAttribute('data-mode', o[0]);
            b.setAttribute('aria-pressed', ui.calibMode === o[0] ? 'true' : 'false');
            seg.appendChild(b);
        });
        calibWrap.appendChild(seg);
        var cupsWrap = fieldText('عدد الكبايات في الكيلو/اللتر', 'f-cups', m.calib.cupsPerKilo, 'كيلو الدقيق بيعمل كم كباية؟', 'decimal');
        cupsWrap.id = 'wrap-cups';
        var perCupWrap = fieldText('وزن/حجم الكباية الواحدة (جم أو مل)', 'f-percup', m.calib.perCup, 'مثال: ١٢٥', 'decimal');
        perCupWrap.id = 'wrap-percup';
        cupsWrap.hidden = ui.calibMode !== 'yield';
        perCupWrap.hidden = ui.calibMode !== 'density';
        calibWrap.appendChild(cupsWrap);
        calibWrap.appendChild(perCupWrap);
        calibWrap.appendChild(el('div', 'help', 'الكباية نفسها هي المرجع: استخدمي كباية واحدة ثابتة، ولا تغيريها.'));
        body.appendChild(calibWrap);

        if (m.kind === 'count') {
            body.appendChild(fieldText('وزن الحبة الصافي (جم)', 'f-unitweight', m.unitWeightG, 'بيضة مقشرة ≈ ٤٥ جم — تُستخدم لتقدير الوزن', 'decimal'));
        }
        body.appendChild(fieldText('وزن الملعقة الكبيرة (جم/مل)', 'f-spoon', m.spoonBase, 'دقيق ٨ · سكر ١٢٫٥ · كاكاو ٥ · زبدة ١٤ · سائل ١٥', 'decimal'));

        var preview = el('div', 'preview-box');
        preview.id = 'f-preview';
        body.appendChild(preview);

        var errBox = el('div', 'field-error');
        errBox.id = 'f-errors';
        body.appendChild(errBox);

        // الأزرار
        var foot = els.sheetFoot;
        clear(foot);
        var saveBtn = el('button', 'btn primary', isNew ? 'إضافة' : 'حفظ');
        saveBtn.type = 'button';
        saveBtn.setAttribute('data-action', 'material-save');
        saveBtn.setAttribute('data-id', m.id);
        foot.appendChild(saveBtn);
        var cancel = el('button', 'btn', 'إلغاء');
        cancel.type = 'button';
        cancel.setAttribute('data-action', 'sheet-close');
        foot.appendChild(cancel);

        if (!isNew) {
            var used = Calc.materialInUse(m.id, state.recipes);
            var del = el('button', 'btn small danger', used.length ? 'أرشفة' : 'حذف');
            del.type = 'button';
            del.setAttribute('data-action', 'material-delete');
            del.setAttribute('data-id', m.id);
            foot.appendChild(del);
        }

        openSheet();
        updateMaterialPreview(m);
        var focusEl = document.getElementById(opts && opts.focusCalib ? 'f-cups' : 'f-name');
        if (focusEl) setTimeout(function () { focusEl.focus(); }, 120);
    }

    function fieldText(label, id, value, help, mode) {
        var f = el('div', 'field');
        var l = el('label', null, label);
        l.setAttribute('for', id);
        f.appendChild(l);
        var input = el('input');
        input.type = 'text';
        input.id = id;
        input.value = value === null || value === undefined ? '' : String(value);
        if (mode === 'decimal') {
            input.setAttribute('inputmode', 'decimal');
            input.classList.add('num');
        }
        f.appendChild(input);
        if (help) f.appendChild(el('div', 'help', help));
        return f;
    }

    function readMaterialForm() {
        return {
            name: document.getElementById('f-name').value.trim(),
            kind: document.getElementById('f-kind').value,
            pack: {
                label: document.getElementById('f-packlabel').value.trim(),
                price: document.getElementById('f-price').value,
                qty: document.getElementById('f-qty').value,
                unit: document.getElementById('f-unit').value
            },
            calib: {
                mode: ui.calibMode,
                cupsPerKilo: document.getElementById('f-cups').value,
                perCup: document.getElementById('f-percup').value,
                calibratedAt: null
            },
            spoonBase: document.getElementById('f-spoon').value,
            unitWeightG: document.getElementById('f-unitweight') ? document.getElementById('f-unitweight').value : null
        };
    }

    function updateMaterialPreview(base) {
        var box = document.getElementById('f-preview');
        if (!box) return;
        var draft = Object.assign({}, base || {}, readMaterialForm());
        draft.pack = Object.assign({}, draft.pack);
        var prices = Calc.materialPrices(draft);
        clear(box);
        if (!prices.ok) {
            box.appendChild(el('div', null, 'الحساب موقوف: ' + prices.reason));
            return;
        }
        var lines = [];
        if (draft.kind === 'count') {
            lines.push('سعر الحبة: ' + money(prices.pricePerPiece, 2));
        } else {
            lines.push('سعر الكباية: ' + money(prices.cupPrice, 2));
            lines.push('سعر الملعقة الكبيرة: ' + money(prices.spoonPrice, 2));
            lines.push('سعر ' + (draft.kind === 'volume' ? 'المل' : 'الجرام') + ': ' + money(prices.pricePerBase, 3));
            if (prices.cupsPerKilo) {
                lines.push('الكباية ≈ ' + fmt(prices.perCup, 1) + (draft.kind === 'volume' ? ' مل' : ' جم') +
                    ' · العبوة تعمل ' + fmt(prices.cupsPerPack, 1) + ' كباية');
            }
        }
        lines.forEach(function (t) { box.appendChild(el('div', null, t)); });
        if (prices.warning) box.appendChild(el('div', 'field-error', prices.warning));
    }

    function saveMaterial(id) {
        var draft = readMaterialForm();
        var errBox = document.getElementById('f-errors');
        var errs = [];

        if (!draft.name) errs.push('اسم المادة مطلوب');
        var price = Calc.parseNumber(draft.pack.price);
        if (!price.ok) errs.push('سعر العبوة: ' + price.reason);
        else if (price.value < 0) errs.push('السعر ما يكون سالب');
        var qty = Calc.parseNumber(draft.pack.qty);
        if (!qty.ok) errs.push('كمية العبوة: ' + qty.reason);
        else if (qty.value <= 0) errs.push('كمية العبوة لازم أكبر من صفر');

        var kindUnit = Calc.kindOfUnit(draft.pack.unit);
        if (kindUnit && kindUnit !== draft.kind) {
            errs.push('وحدة العبوة «' + draft.pack.unit + '» ما تناسب نوع المادة');
        }

        if (draft.kind !== 'count') {
            if (ui.calibMode === 'yield') {
                var c = Calc.parseNumber(draft.calib.cupsPerKilo);
                if (!c.ok) errs.push('عدد الكبايات في الكيلو/اللتر مطلوب');
                else if (c.value <= 0) errs.push('عدد الكبايات لازم أكبر من صفر');
            } else {
                var pc = Calc.parseNumber(draft.calib.perCup);
                if (!pc.ok) errs.push('وزن الكباية مطلوب');
                else if (pc.value <= 0) errs.push('وزن الكباية لازم أكبر من صفر');
            }
            var sp = Calc.parseNumber(draft.spoonBase);
            if (draft.spoonBase !== '' && (!sp.ok || sp.value <= 0)) errs.push('وزن الملعقة لازم أكبر من صفر');
        }

        // تكرار الاسم
        var dup = state.materials.filter(function (m) {
            return m.id !== id && !m.archived && m.name.trim() === draft.name;
        });
        if (dup.length) errs.push('في مادة بنفس الاسم');

        if (errs.length) {
            clear(errBox);
            errs.forEach(function (e) { errBox.appendChild(el('div', null, '• ' + e)); });
            return;
        }
        clear(errBox);

        var target = findMaterial(id);
        var priceChanged = !target || String(target.pack.price) !== String(draft.pack.price);
        if (!target) {
            target = { id: id, priceHistory: [], archived: false, priceUpdatedAt: null };
            state.materials.push(target);
        }
        target.name = draft.name;
        target.kind = draft.kind;
        target.pack = draft.pack;
        target.calib = {
            mode: ui.calibMode,
            cupsPerKilo: ui.calibMode === 'yield' ? draft.calib.cupsPerKilo : null,
            perCup: ui.calibMode === 'density' ? draft.calib.perCup : null,
            calibratedAt: new Date().toISOString()
        };
        target.spoonBase = draft.spoonBase;
        if (draft.kind === 'count') target.unitWeightG = draft.unitWeightG;
        if (priceChanged) target.priceSource = 'user';

        if (priceChanged) {
            var pv = Calc.parseNumber(draft.pack.price);
            if (pv.ok && pv.value > 0) {
                target.priceUpdatedAt = new Date().toISOString();
                target.priceHistory = (target.priceHistory || []).concat([{ at: target.priceUpdatedAt, price: pv.value }]).slice(-12);
            }
        }

        save();
        closeSheet();
        renderMaterials();
        renderAlerts();
        toast('تم حفظ ' + target.name);
        if (ui.tab === 'pricing') renderPricing();
    }

    function deleteMaterial(id) {
        var m = findMaterial(id);
        if (!m) return;
        var used = Calc.materialInUse(id, state.recipes);
        if (used.length) {
            m.archived = true;
            save();
            closeSheet();
            renderMaterials();
            toast('أُرشفت — ' + used.length + ' وصفة كانت تستخدمها');
            return;
        }
        if (!window.confirm('حذف «' + m.name + '» نهائي؟')) return;
        state.materials = state.materials.filter(function (x) { return x.id !== id; });
        save();
        closeSheet();
        renderMaterials();
        toast('انحذفت');
    }

    /* ---------------- لوحة تحديث الأسعار ---------------- */
    function openBulkSheet() {
        ui.sheet = 'bulk';
        els.sheetTitle.textContent = 'حدّثي الأسعار';
        var body = els.sheetBody;
        clear(body);
        body.appendChild(el('div', 'help', 'مرتبة بالأقدم أولاً. حدّثي اللي تعرفيه وسيبي الباقي.'));

        var sorted = activeMaterials().filter(function (m) {
            var d = daysAgo(m.priceUpdatedAt);
            return m.priceUpdatedAt === null || d === null || d > state.settings.priceWarnDays;
        }).sort(function (a, b) {
            var ta = a.priceUpdatedAt ? Date.parse(a.priceUpdatedAt) : 0;
            var tb = b.priceUpdatedAt ? Date.parse(b.priceUpdatedAt) : 0;
            return ta - tb;
        });

        if (!sorted.length) {
            body.appendChild(el('div', 'empty', 'كل الأسعار حديثة. تمام.'));
        }

        sorted.forEach(function (m) {
            var row = el('div', 'field');
            var d = daysAgo(m.priceUpdatedAt);
            var l = el('label', null, m.name + (d === null ? ' — بلا تاريخ' : ' — قبل ' + fmt(d, 0) + ' يوم'));
            row.appendChild(l);
            var input = el('input');
            input.type = 'text';
            input.setAttribute('inputmode', 'decimal');
            input.classList.add('num');
            input.value = m.pack.price || '';
            input.setAttribute('data-bulk-price', m.id);
            row.appendChild(input);
            row.appendChild(el('div', 'help', 'العبوة: ' + (m.pack.label || m.pack.qty + ' ' + m.pack.unit)));
            body.appendChild(row);
        });

        var foot = els.sheetFoot;
        clear(foot);
        var ok = el('button', 'btn primary', 'حفظ الأسعار');
        ok.type = 'button';
        ok.setAttribute('data-action', 'bulk-save');
        foot.appendChild(ok);
        var cancel = el('button', 'btn', 'إلغاء');
        cancel.type = 'button';
        cancel.setAttribute('data-action', 'sheet-close');
        foot.appendChild(cancel);
        openSheet();
    }

    function saveBulk() {
        var inputs = els.sheetBody.querySelectorAll('[data-bulk-price]');
        var changed = 0;
        Array.prototype.forEach.call(inputs, function (inp) {
            var m = findMaterial(inp.getAttribute('data-bulk-price'));
            if (!m) return;
            var v = Calc.parseNumber(inp.value);
            if (!v.ok || v.value < 0) return;
            if (String(v.value) !== String(m.pack.price)) {
                m.pack.price = inp.value;
                if (v.value > 0) {
                    m.priceUpdatedAt = new Date().toISOString();
                    m.priceHistory = (m.priceHistory || []).concat([{ at: m.priceUpdatedAt, price: v.value }]).slice(-12);
                }
                changed++;
            }
        });
        save();
        closeSheet();
        renderMaterials();
        renderAlerts();
        toast(changed ? 'تحدّثت ' + changed + ' مادة' : 'ما تغير شي');
        if (ui.tab === 'pricing') renderPricing();
    }
/* ============================================================
   app.js — الجزء الثاني: الوصفات، التسعير، النسخ الاحتياطي، الأحداث
   ============================================================ */

    /* ---------------- اللوحة ---------------- */
    function openSheet() {
        els.sheetBackdrop.hidden = false;
        document.body.style.overflow = 'hidden';
    }

    function closeSheet() {
        els.sheetBackdrop.hidden = true;
        ui.sheet = null;
        ui.editingId = null;
        document.body.style.overflow = '';
        clear(els.sheetBody);
        clear(els.sheetFoot);
    }

    /* ============================================================
       تبويب ٢: الوصفات
       ============================================================ */
    function renderRecipes() {
        var list = els.recipesList;
        clear(list);
        var map = materialsById();

        if (!state.recipes.length) {
            list.appendChild(el('div', 'empty', 'ما في وصفات بعد. ابدئي بوصفة واحدة.'));
            return;
        }

        state.recipes.forEach(function (r) {
            var card = el('div', 'recipe-item');
            var top = el('div', 'recipe-top');
            var left = el('div');
            var nameRow = el('div', 'mat-name');
            nameRow.appendChild(document.createTextNode(r.name));
            if (r.isExample) {
                var b = el('span', 'badge', 'مثال');
                b.style.marginInlineStart = '6px';
                nameRow.appendChild(b);
            }
            left.appendChild(nameRow);
            left.appendChild(el('div', 'mat-sub', r.lines.length + ' مكوّن · ' + (r.pieces || 0) + ' قطعة · صينية ' + (r.panCm || 0) + ' سم'));
            top.appendChild(left);

            var cost = Calc.recipeCost(r, map);
            top.appendChild(el('div', 'recipe-cost', cost.ok ? money(cost.total, 0) : 'ناقص'));
            card.appendChild(top);

            if (!cost.ok) {
                card.appendChild(el('div', 'field-error', 'ما ينحسب: ' + cost.errors[0]));
            } else {
                var chips = el('div', 'mat-prices');
                cost.lines.slice(0, 4).forEach(function (l) {
                    var c = el('span', 'price-chip');
                    c.appendChild(document.createTextNode(l.name + ' '));
                    c.appendChild(el('b', null, fmt(l.qty, 2) + ' ' + l.unit));
                    chips.appendChild(c);
                });
                if (cost.lines.length > 4) {
                    chips.appendChild(el('span', 'price-chip', '+' + (cost.lines.length - 4)));
                }
                card.appendChild(chips);
            }

            var actions = el('div', 'mat-actions');
            var edit = el('button', 'btn small', 'تعديل');
            edit.setAttribute('data-action', 'recipe-edit');
            edit.setAttribute('data-id', r.id);
            actions.appendChild(edit);
            var price = el('button', 'btn small', 'تسعير');
            price.setAttribute('data-action', 'recipe-price');
            price.setAttribute('data-id', r.id);
            actions.appendChild(price);
            card.appendChild(actions);

            list.appendChild(card);
        });
    }

    function openRecipeSheet(id) {
        ui.sheet = 'recipe';
        ui.editingId = id || null;
        var r = id ? findRecipe(id) : null;
        var isNew = !r;
        if (isNew) {
            r = { id: Store.uid('r'), name: '', lines: [], pieces: 12, panCm: 20, isExample: false };
        }

        els.sheetTitle.textContent = isNew ? 'وصفة جديدة' : 'تعديل: ' + r.name;
        var body = els.sheetBody;
        clear(body);

        body.appendChild(fieldText('اسم الوصفة', 'r-name', r.name, 'مثال: كيكة شوكولاتة'));

        var grid = el('div', 'two-col');
        grid.appendChild(fieldText('عدد القطع', 'r-pieces', r.pieces, 'كم قطعة تطلع؟', 'decimal'));
        grid.appendChild(fieldText('قطر الصينية (سم)', 'r-pan', r.panCm, '', 'decimal'));
        body.appendChild(grid);

        var t = el('div', 'section-title');
        t.appendChild(el('span', null, 'المقادير'));
        body.appendChild(t);

        var linesWrap = el('div');
        linesWrap.id = 'r-lines';
        body.appendChild(linesWrap);

        r.lines.forEach(function (line, i) {
            linesWrap.appendChild(recipeLineRow(line, i));
        });

        var add = el('button', 'btn small', '+ مكوّن');
        add.type = 'button';
        add.setAttribute('data-action', 'recipe-add-line');
        body.appendChild(add);

        var total = el('div', 'preview-box');
        total.id = 'r-total';
        body.appendChild(total);
        updateRecipeTotal(r);

        var errBox = el('div', 'field-error');
        errBox.id = 'r-errors';
        body.appendChild(errBox);

        var foot = els.sheetFoot;
        clear(foot);
        var saveBtn = el('button', 'btn primary', isNew ? 'إضافة' : 'حفظ');
        saveBtn.type = 'button';
        saveBtn.setAttribute('data-action', 'recipe-save');
        saveBtn.setAttribute('data-id', r.id);
        foot.appendChild(saveBtn);
        var cancel = el('button', 'btn', 'إلغاء');
        cancel.type = 'button';
        cancel.setAttribute('data-action', 'sheet-close');
        foot.appendChild(cancel);
        if (!isNew) {
            var del = el('button', 'btn small danger', 'حذف');
            del.type = 'button';
            del.setAttribute('data-action', 'recipe-delete');
            del.setAttribute('data-id', r.id);
            foot.appendChild(del);
        }

        openSheet();
    }

    function recipeLineRow(line, index) {
        var row = el('div', 'line-row');
        row.setAttribute('data-line-index', String(index));

        var sel = el('select');
        sel.setAttribute('data-line-material', String(index));
        var opts = activeMaterials();
        var placeholder = el('option', null, '— اختاري مادة —');
        placeholder.value = '';
        sel.appendChild(placeholder);
        opts.forEach(function (m) {
            var o = el('option', null, m.name);
            o.value = m.id;
            if (m.id === line.materialId) o.selected = true;
            sel.appendChild(o);
        });
        row.appendChild(sel);

        var qty = el('input');
        qty.type = 'text';
        qty.setAttribute('inputmode', 'decimal');
        qty.classList.add('num');
        qty.value = line.qty === undefined ? '' : String(line.qty);
        qty.setAttribute('data-line-qty', String(index));
        qty.setAttribute('aria-label', 'الكمية');
        row.appendChild(qty);

        var unit = el('select');
        unit.setAttribute('data-line-unit', String(index));
        var mat = line.materialId ? findMaterial(line.materialId) : null;
        var units = mat ? (Calc.UNITS_BY_KIND[mat.kind] || []) : ['كباية', 'ملعقة كبيرة', 'ملعقة صغيرة', 'جم'];
        units.forEach(function (u) {
            var o = el('option', null, u);
            o.value = u;
            if (u === line.unit) o.selected = true;
            unit.appendChild(o);
        });
        row.appendChild(unit);

        var del = el('button', 'del', '✕');
        del.type = 'button';
        del.setAttribute('data-action', 'recipe-del-line');
        del.setAttribute('data-line', String(index));
        del.setAttribute('aria-label', 'حذف المكوّن');
        row.appendChild(del);

        return row;
    }

    function readRecipeLines() {
        var wrap = document.getElementById('r-lines');
        if (!wrap) return [];
        var rows = wrap.querySelectorAll('.line-row');
        var lines = [];
        Array.prototype.forEach.call(rows, function (row) {
            var i = row.getAttribute('data-line-index');
            var matId = row.querySelector('[data-line-material]').value;
            var qty = row.querySelector('[data-line-qty]').value;
            var unit = row.querySelector('[data-line-unit]').value;
            if (!matId) return;
            lines.push({ materialId: matId, qty: qty, unit: unit });
        });
        return lines;
    }

    function updateRecipeTotal(base) {
        var box = document.getElementById('r-total');
        if (!box) return;
        var lines = readRecipeLines();
        var draft = Object.assign({}, base || {}, { lines: lines });
        var cost = Calc.recipeCost(draft, materialsById());
        clear(box);
        box.appendChild(el('div', null, 'تكلفة المقادير الصافية: ' + (cost.ok ? money(cost.total, 0) : 'ناقصة')));
        if (!cost.ok) {
            cost.errors.slice(0, 3).forEach(function (e) { box.appendChild(el('div', 'field-error', '• ' + e)); });
        }
    }

    function saveRecipe(id) {
        var name = document.getElementById('r-name').value.trim();
        var pieces = document.getElementById('r-pieces').value;
        var pan = document.getElementById('r-pan').value;
        var lines = readRecipeLines();
        var errBox = document.getElementById('r-errors');
        var errs = [];

        if (!name) errs.push('اسم الوصفة مطلوب');
        if (!lines.length) errs.push('أضيفي مكوّناً واحداً على الأقل');
        var piecesV = Calc.parseNumber(pieces);
        if (!piecesV.ok || piecesV.value <= 0) errs.push('عدد القطع لازم أكبر من صفر');
        var panV = Calc.parseNumber(pan);
        if (!panV.ok || panV.value <= 0) errs.push('قطر الصينية لازم أكبر من صفر');

        lines.forEach(function (l) {
            var q = Calc.parseNumber(l.qty);
            if (!q.ok || q.value <= 0) errs.push('كمية مكوّن ناقصة أو صفر');
        });

        if (errs.length) {
            clear(errBox);
            errs.slice(0, 4).forEach(function (e) { errBox.appendChild(el('div', null, '• ' + e)); });
            return;
        }
        clear(errBox);

        var target = findRecipe(id);
        if (!target) {
            target = { id: id, isExample: false };
            state.recipes.push(target);
        }
        target.name = name;
        target.lines = lines;
        target.pieces = piecesV.value;
        target.panCm = panV.value;

        save();
        closeSheet();
        renderRecipes();
        toast('تم حفظ الوصفة');
    }

    function deleteRecipe(id) {
        var r = findRecipe(id);
        if (!r) return;
        if (!window.confirm('حذف «' + r.name + '»؟')) return;
        state.recipes = state.recipes.filter(function (x) { return x.id !== id; });
        save();
        closeSheet();
        renderRecipes();
        toast('انحذفت');
    }

    /* ============================================================
       تبويب ٣: التسعير
       ============================================================ */
    function pricingState() {
        if (!ui.pricing.recipeId || !findRecipe(ui.pricing.recipeId)) {
            var first = state.recipes[0];
            ui.pricing.recipeId = first ? first.id : null;
        }
        if (!ui.pricing.scaleMode) ui.pricing.scaleMode = '1';
        if (!ui.pricing.scaleCustom) ui.pricing.scaleCustom = '';
        return ui.pricing;
    }

    function renderPricing() {
        var form = els.pricingForm;
        clear(form);
        clear(els.pricingTop);
        var ps = pricingState();

        if (!state.recipes.length) {
            form.appendChild(el('div', 'empty', 'أضيفي وصفة أولاً من تبويب الوصفات.'));
            clear(els.pricingSummary);
            return;
        }

        var card = el('div', 'card');
        var head = el('div', 'card-head');
        head.appendChild(el('h2', null, 'التسعيرة'));
        head.appendChild(el('span', 'hint', 'كل الأرقام بالجنيه السوداني'));
        card.appendChild(head);

        // الوصفة
        var f1 = el('div', 'field');
        f1.appendChild(el('label', null, 'الوصفة'));
        var sel = el('select');
        sel.id = 'p-recipe';
        state.recipes.forEach(function (r) {
            var o = el('option', null, r.name);
            o.value = r.id;
            if (r.id === ps.recipeId) o.selected = true;
            sel.appendChild(o);
        });
        f1.appendChild(sel);
        card.appendChild(f1);

        // المضاعف
        var f2 = el('div', 'field');
        f2.appendChild(el('label', null, 'حجم الصينية (المضاعف)'));
        var seg = el('div', 'seg');
        [['1', 'نفس الحجم'], ['1.44', '٢٠ ← ٢٤ سم'], ['1.96', '٢٠ ← ٢٨ سم'], ['custom', 'مخصص']].forEach(function (o) {
            var b = el('button', 'btn small', o[1]);
            b.type = 'button';
            b.setAttribute('data-action', 'scale-mode');
            b.setAttribute('data-mode', o[0]);
            b.setAttribute('aria-pressed', ps.scaleMode === o[0] ? 'true' : 'false');
            seg.appendChild(b);
        });
        f2.appendChild(seg);
        var customWrap = fieldText('مضاعف مخصص (٠٫٢٥ – ٤)', 'p-scale-custom', ps.scaleCustom, 'مثال: ١٫٥', 'decimal');
        customWrap.hidden = ps.scaleMode !== 'custom';
        f2.appendChild(customWrap);
        f2.appendChild(el('div', 'help', 'المضاعف للحجم فقط: الزمن ما يتضاعف، والقالب الأكبر يحتاج حرارة أقل.'));
        card.appendChild(f2);

        var card2 = el('div', 'card');
        var h2b = el('div', 'card-head');
        h2b.appendChild(el('h2', null, 'التكاليف والربح'));
        card2.appendChild(h2b);

        // النسب والتكاليف
        var t1 = el('div', 'section-title');
        t1.appendChild(el('span', null, 'الهدر والفشل والتكاليف'));
        card2.appendChild(t1);

        var g1 = el('div', 'two-col');
        g1.appendChild(fieldText('فاقد تشطيب %', 'p-waste', state.settings.wastePct, 'بقايا في الأواني', 'decimal'));
        g1.appendChild(fieldText('نسبة فشل/تالف %', 'p-fail', state.settings.failPct, 'دفعة تخرب كلها', 'decimal'));
        card2.appendChild(g1);

        var g2 = el('div', 'two-col');
        g2.appendChild(fieldText('تغليف (' + currency() + ')', 'p-packaging', state.settings.packaging, 'كرتونة وقاعدة وورق', 'decimal'));
        g2.appendChild(fieldText('توصيل (' + currency() + ')', 'p-delivery', state.settings.delivery, 'لو بتوصّلي', 'decimal'));
        card2.appendChild(g2);

        var g3 = el('div', 'two-col');
        g3.appendChild(fieldText('وقت العمل (دقيقة)', 'p-minutes', state.settings.laborMinutes, 'تحضير + خبز + تشطيب', 'decimal'));
        g3.appendChild(fieldText('أجر الساعة (' + currency() + ')', 'p-rate', state.settings.laborRate, 'سيبيها فاضية لو ما بتحسبي وقتك', 'decimal'));
        card2.appendChild(g3);

        var t2 = el('div', 'section-title');
        t2.appendChild(el('span', null, 'الكهرباء (فرن كهربائي)'));
        card2.appendChild(t2);

        var g4 = el('div', 'two-col');
        g4.appendChild(fieldText('قدرة الفرن (كيلوواط)', 'p-kw', state.settings.energy.ovenKw, 'من لوحة الفرن', 'decimal'));
        g4.appendChild(fieldText('ساعات الخبز', 'p-hours', state.settings.energy.hours, 'مثال: ٠٫٧٥', 'decimal'));
        card2.appendChild(g4);

        var g5 = el('div', 'two-col');
        g5.appendChild(fieldText('مبلغ آخر شحن (' + currency() + ')', 'p-recharge', state.settings.energy.rechargeAmount, 'العداد', 'decimal'));
        g5.appendChild(fieldText('الوحدات المضافة (kWh)', 'p-units', state.settings.energy.rechargeUnits, 'الوحدات', 'decimal'));
        card2.appendChild(g5);
        card2.appendChild(fieldText('أو سعر الكيلوواط مباشرة', 'p-kwh-rate', state.settings.energy.rateOverride, 'يُستخدم لو ما عرفتي الوحدات', 'decimal'));
        card2.appendChild(el('div', 'help', 'الرقم تقدير أعلى: الترموستات يقطع ويرجع، فالاستهلاك الفعلي أقل.'));

        var t3 = el('div', 'section-title');
        t3.appendChild(el('span', null, 'الربح'));
        card2.appendChild(t3);

        var seg2 = el('div', 'seg');
        [['margin', 'هامش من سعر البيع'], ['markup', 'علامة على التكلفة']].forEach(function (o) {
            var b = el('button', 'btn small', o[1]);
            b.type = 'button';
            b.setAttribute('data-action', 'profit-mode');
            b.setAttribute('data-mode', o[0]);
            b.setAttribute('aria-pressed', state.settings.profitMode === o[0] ? 'true' : 'false');
            seg2.appendChild(b);
        });
        card2.appendChild(seg2);

        var g6 = el('div', 'two-col');
        g6.appendChild(fieldText(state.settings.profitMode === 'margin' ? 'الهامش %' : 'العلامة %', 'p-profit', state.settings.profitPct, '', 'decimal'));
        var roundWrap = el('div', 'field');
        roundWrap.appendChild(el('label', null, 'التقريب للعرض'));
        var rsel = el('select');
        rsel.id = 'p-rounding';
        [[0, 'بلا تقريب'], [500, 'أقرب ٥٠٠'], [1000, 'أقرب ١٠٠٠']].forEach(function (o) {
            var op = el('option', null, o[1]);
            op.value = String(o[0]);
            if (Number(state.settings.rounding) === o[0]) op.selected = true;
            rsel.appendChild(op);
        });
        roundWrap.appendChild(rsel);
        g6.appendChild(roundWrap);
        card2.appendChild(g6);

        // بطاقة ١: الوصفة والمضاعف (فوق الملخص)
        els.pricingTop.appendChild(card);

        // بطاقة ٢: التكاليف والربح (تحت الملخص)
        form.appendChild(card2);

        var saveBtn = el('button', 'btn block', 'حفظ التسعيرة في السجل');
        saveBtn.type = 'button';
        saveBtn.setAttribute('data-action', 'quote-save');
        form.appendChild(saveBtn);

        computePricing();
        renderQuotes();
    }

    function scaleValue() {
        var ps = pricingState();
        if (ps.scaleMode === 'custom') {
            var v = Calc.parseNumber(ps.scaleCustom);
            return v.ok ? v.value : 1;
        }
        return parseFloat(ps.scaleMode) || 1;
    }

    function computePricing() {
        var summary = els.pricingSummary;
        clear(summary);
        var ps = pricingState();
        var recipe = findRecipe(ps.recipeId);
        if (!recipe) return;

        var scale = scaleValue();
        var piecesScaled = Math.round((Number(recipe.pieces) || 0) * scale);

        var result = Calc.quote({
            lines: recipe.lines,
            materialsById: materialsById(),
            scale: scale,
            wastePct: state.settings.wastePct,
            failPct: state.settings.failPct,
            packaging: state.settings.packaging,
            delivery: state.settings.delivery,
            laborMinutes: state.settings.laborMinutes,
            laborRate: state.settings.laborRate,
            energy: state.settings.energy,
            profitMode: state.settings.profitMode,
            profitPct: state.settings.profitPct,
            pieces: piecesScaled,
            rounding: state.settings.rounding,
            bakeLossPct: state.settings.bakeLossPct
        });

        var card = el('div', 'card summary');

        if (!result.ok) {
            card.appendChild(el('div', 'alert bad', 'التسعير موقوف: ' + result.reason));
            if (result.errors) {
                result.errors.slice(0, 4).forEach(function (e) {
                    card.appendChild(el('div', 'field-error', '• ' + e));
                });
            }
            var goto = el('button', 'btn small', 'روحي للمواد');
            goto.setAttribute('data-action', 'goto-materials');
            card.appendChild(goto);
            summary.appendChild(card);
            return;
        }

        var big = el('div', 'big-price');
        big.appendChild(el('div', 'label', 'سعر البيع المقترح'));
        var v = el('div', 'value');
        v.appendChild(el('bdi', null, money(result.displayPrice, 0)));
        big.appendChild(v);
        if (result.displayPrice !== result.selling) {
            var exact = el('div', 'exact');
            exact.appendChild(document.createTextNode('الرقم الدقيق '));
            exact.appendChild(el('bdi', null, money(result.selling, 2)));
            big.appendChild(exact);
        }
        card.appendChild(big);

        function row(k, value, cls) {
            var r = el('div', 'sum-row' + (cls ? ' ' + cls : ''));
            r.appendChild(el('span', 'k', k));
            var val = el('span', 'v');
            val.appendChild(el('bdi', null, value));
            r.appendChild(val);
            card.appendChild(r);
        }

        row('تكلفة المقادير', money(result.directCost, 0));
        row('هدر تشطيب', money(result.waste, 0));
        row('احتياطي فشل', money(result.fail, 0));
        if (result.packaging) row('تغليف', money(result.packaging, 0));
        if (result.delivery) row('توصيل', money(result.delivery, 0));
        if (result.labor) row('عمالة (' + fmt(result.laborMinutes, 0) + ' دقيقة)', money(result.labor, 0));
        row('كهرباء' + (result.energyNote ? ' (تقدير)' : ''), money(result.energy, 0), 'total');
        row('إجمالي التكلفة الحقيقية', money(result.trueCost, 0), 'total');
        row('صافي الربح', money(result.profit, 0));
        row('الهامش الفعلي من السعر', fmt(result.marginActual, 1) + '%');
        row('العلامة على التكلفة', fmt(result.markupActual, 1) + '%');

        var pph = result.profitPerHour;
        if (pph === null) {
            row('ربحك في الساعة', 'ما دخلتي وقت ولا أجر');
        } else {
            row('ربحك في الساعة', money(pph, 0));
        }

        if (result.perPiece !== null) row('سعر القطعة (' + fmt(result.pieces, 0) + ')', money(result.perPiece, 0));
        if (result.finalWeight) {
            row('الوزن بعد الخبز ≈', fmt(result.finalWeight / 1000, 2) + ' كجم');
            row('سعر الكيلو', money(result.pricePerKg, 0));
        }

        card.appendChild(el('div', 'kv-note', 'الكهرباء تقدير أعلى (٣ كيلوواط × ساعات الخبز × سعر الكيلوواط).'));

        if (result.profitPerHour === null) {
            card.appendChild(el('div', 'alert warn', 'ما حسبتي وقتك — الربح اللي فوق على المجهود بس، مو على ساعاتك.'));
        }

        // تنبيه تقريب البيض والحبات
        var countLines = recipe.lines.filter(function (l) {
            var m = findMaterial(l.materialId);
            return m && m.kind === 'count';
        });
        if (countLines.length && scale !== 1) {
            card.appendChild(el('div', 'alert info', 'الحبات ما تتصفّ نص: قرّبي البيض لأعلى (مثلاً ٣ × ' + fmt(scale, 2) + ' = ' + fmt(Math.ceil(3 * scale), 0) + ').'));
        }

        var actions = el('div', 'row');
        var c1 = el('button', 'btn small', 'نسخ الملخص الداخلي');
        c1.setAttribute('data-action', 'copy-internal');
        actions.appendChild(c1);
        var c2 = el('button', 'btn small primary', 'نسخ عرض للعميل');
        c2.setAttribute('data-action', 'copy-customer');
        actions.appendChild(c2);
        card.appendChild(actions);

        summary.appendChild(card);
        ui.lastQuote = result;
        ui.lastRecipe = recipe;
        ui.lastPieces = piecesScaled;
    }

    function internalSummaryText() {
        var q = ui.lastQuote, r = ui.lastRecipe;
        if (!q) return '';
        var lines = [];
        lines.push('تسعيرة داخلية — ' + r.name);
        lines.push('التاريخ: ' + new Date().toLocaleDateString('ar-EG'));
        lines.push('المضاعف: ' + fmt(q.scale, 2) + ' · القطع: ' + fmt(q.pieces, 0));
        lines.push('المقادير: ' + money(q.directCost, 0));
        lines.push('هدر: ' + money(q.waste, 0) + ' · فشل: ' + money(q.fail, 0));
        lines.push('تغليف: ' + money(q.packaging, 0) + ' · توصيل: ' + money(q.delivery, 0));
        lines.push('عمالة: ' + money(q.labor, 0) + ' · كهرباء: ' + money(q.energy, 0));
        lines.push('التكلفة الحقيقية: ' + money(q.trueCost, 0));
        lines.push('السعر: ' + money(q.selling, 2) + (q.displayPrice !== q.selling ? ' (للعرض ' + money(q.displayPrice, 0) + ')' : ''));
        lines.push('الربح: ' + money(q.profit, 0) + ' · الهامش ' + fmt(q.marginActual, 1) + '%');
        if (q.profitPerHour !== null) lines.push('ربح الساعة: ' + money(q.profitPerHour, 0));
        return lines.join('\n');
    }

    function customerSummaryText() {
        var q = ui.lastQuote, r = ui.lastRecipe;
        if (!q) return '';
        var lines = [];
        lines.push(r.name);
        lines.push('الحجم: صينية ' + (r.panCm || '') + ' سم · ' + fmt(q.pieces, 0) + ' قطعة');
        lines.push('السعر: ' + money(q.displayPrice, 0));
        lines.push('التسليم: ' + new Date().toLocaleDateString('ar-EG'));
        return lines.join('\n');
    }

    function copyText(text, label) {
        if (!text) { toast('ما في شي للنسخ'); return; }
        function fallback() {
            var ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); toast(label + ' انسخ'); } catch (e) { toast('انسخيه يدوياً'); }
            ta.remove();
            showCopySheet(text, label);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
                toast(label + ' انسخ');
            }).catch(fallback);
        } else {
            fallback();
        }
    }

    function showCopySheet(text, label) {
        ui.sheet = 'copy';
        els.sheetTitle.textContent = label;
        var body = els.sheetBody;
        clear(body);
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.rows = 12;
        ta.dir = 'auto';
        body.appendChild(ta);
        ta.focus();
        ta.select();
        var foot = els.sheetFoot;
        clear(foot);
        var close = el('button', 'btn primary', 'تم');
        close.type = 'button';
        close.setAttribute('data-action', 'sheet-close');
        foot.appendChild(close);
        openSheet();
    }

    /* ---------------- سجل التسعيرات ---------------- */
    function renderQuotes() {
        var list = els.quotesList;
        clear(list);
        els.quotesCount.textContent = state.quotes.length ? state.quotes.length + ' تسعيرة' : '';
        if (!state.quotes.length) {
            list.appendChild(el('div', 'empty', 'التسعيرات المحفوظة تبقى بلقطة أسعارها — ما تتغير لو رفعتِ الأسعار.'));
            return;
        }
        state.quotes.forEach(function (q) {
            var item = el('div', 'quote-item');
            var h = el('div', 'qh');
            h.appendChild(el('span', null, q.recipeName));
            var price = el('span');
            price.appendChild(el('bdi', null, money(q.result.selling, 0)));
            h.appendChild(price);
            item.appendChild(h);
            var d = el('div', 'qd');
            d.appendChild(el('bdi', null, new Date(q.at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) +
                ' · تكلفة ' + money(q.result.trueCost, 0) + ' · ربح ' + money(q.result.profit, 0)));
            item.appendChild(d);
            var del = el('button', 'btn small danger', 'حذف');
            del.setAttribute('data-action', 'quote-delete');
            del.setAttribute('data-id', q.id);
            del.style.marginTop = '6px';
            item.appendChild(del);
            list.appendChild(item);
        });
    }

    function saveQuote() {
        var q = ui.lastQuote, r = ui.lastRecipe;
        if (!q || !r) { toast('ما في تسعيرة صالحة'); return; }
        var snapshot = {};
        r.lines.forEach(function (l) {
            var m = findMaterial(l.materialId);
            if (m) {
                var p = Calc.pricePerBase(m);
                if (p.ok) snapshot[l.materialId] = p.value;
            }
        });
        state.quotes.unshift({
            id: Store.uid('q'),
            recipeId: r.id,
            recipeName: r.name,
            at: new Date().toISOString(),
            scale: q.scale,
            pieces: q.pieces,
            priceSnapshot: snapshot,
            settings: JSON.parse(JSON.stringify({
                wastePct: state.settings.wastePct, failPct: state.settings.failPct,
                packaging: state.settings.packaging, delivery: state.settings.delivery,
                laborMinutes: state.settings.laborMinutes, laborRate: state.settings.laborRate,
                profitMode: state.settings.profitMode, profitPct: state.settings.profitPct
            })),
            result: {
                directCost: q.directCost, waste: q.waste, fail: q.fail, packaging: q.packaging,
                delivery: q.delivery, labor: q.labor, energy: q.energy, trueCost: q.trueCost,
                selling: q.selling, displayPrice: q.displayPrice, profit: q.profit,
                marginActual: q.marginActual, profitPerHour: q.profitPerHour, perPiece: q.perPiece
            }
        });
        save();
        renderQuotes();
        toast('انحفظت في السجل');
    }

    /* ============================================================
       النسخة الاحتياطية
       ============================================================ */
    function openBackupSheet() {
        ui.sheet = 'backup';
        els.sheetTitle.textContent = 'نسخة احتياطية';
        var body = els.sheetBody;
        clear(body);

        var last = daysAgo(state.settings.lastExportAt);
        body.appendChild(el('div', 'help', last === null
            ? 'ما في نسخة محفوظة بعد. التصدير يحفظ الأسعار والوصفات والمعايرة كلها في ملف واحد.'
            : 'آخر تصدير قبل ' + fmt(last, 0) + ' ' + dayWord(last) + '.'));

        var b1 = el('button', 'btn primary block', 'تصدير ملف JSON');
        b1.type = 'button';
        b1.setAttribute('data-action', 'export-download');
        body.appendChild(b1);

        var b2 = el('button', 'btn block', 'عرض النص للنسخ اليدوي');
        b2.type = 'button';
        b2.setAttribute('data-action', 'export-text');
        b2.style.marginTop = '8px';
        body.appendChild(b2);

        var hr = el('div', 'hr');
        body.appendChild(hr);

        body.appendChild(el('div', 'section-title')).appendChild(el('span', null, 'استيراد'));

        var fileField = el('div', 'field');
        fileField.appendChild(el('label', null, 'اختاري ملف النسخة'));
        var pick = el('label', 'btn block', '📄 اختاري ملفاً');
        pick.setAttribute('for', 'import-file');
        var fi = document.createElement('input');
        fi.type = 'file';
        fi.accept = 'application/json,.json';
        fi.id = 'import-file';
        fi.style.display = 'none';
        fileField.appendChild(pick);
        fileField.appendChild(fi);
        body.appendChild(fileField);

        var pasteField = el('div', 'field');
        pasteField.appendChild(el('label', null, 'أو الصقي النص هنا'));
        var ta = document.createElement('textarea');
        ta.id = 'import-text';
        ta.rows = 5;
        ta.dir = 'ltr';
        pasteField.appendChild(ta);
        body.appendChild(pasteField);

        var b3 = el('button', 'btn block', 'معاينة الاستيراد');
        b3.type = 'button';
        b3.setAttribute('data-action', 'import-preview');
        body.appendChild(b3);

        var preview = el('div', 'preview-box');
        preview.id = 'import-preview';
        body.appendChild(preview);

        var hr2 = el('div', 'hr');
        body.appendChild(hr2);

        var b4 = el('button', 'btn small block', 'طلب تخزين دائم من المتصفح');
        b4.type = 'button';
        b4.setAttribute('data-action', 'persist-request');
        body.appendChild(b4);

        var foot = els.sheetFoot;
        clear(foot);
        var close = el('button', 'btn', 'إغلاق');
        close.type = 'button';
        close.setAttribute('data-action', 'sheet-close');
        foot.appendChild(close);
        openSheet();
    }

    function doExportDownload() {
        var text = Store.exportPayload(state);
        state.settings.lastExportAt = new Date().toISOString();
        save();
        var name = 'cake-calc-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        try {
            var blob = new Blob([text], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
            toast('انزل الملف: ' + name);
        } catch (e) {
            showCopySheet(text, 'انسخي النص واحفظيه كملف');
        }
        renderAlerts();
        if (ui.sheet === 'backup') openBackupSheet();
    }

    function previewImport() {
        var text = document.getElementById('import-text').value.trim();
        var box = document.getElementById('import-preview');
        clear(box);
        if (!text) { box.appendChild(el('div', 'field-error', 'الصقي نص النسخة أو اختاري ملفاً')); return; }
        var r = Store.importPayload(text);
        if (!r.ok) {
            box.appendChild(el('div', 'field-error', 'مرفوض: ' + r.reason + ' — ما تم أي تغيير'));
            return;
        }
        box.appendChild(el('div', null, 'الملف صالح: ' + r.state.materials.length + ' مادة، ' + r.state.recipes.length + ' وصفة، ' + r.state.quotes.length + ' تسعيرة.'));
        if (r.exportedAt) box.appendChild(el('div', null, 'تاريخ النسخة: ' + new Date(r.exportedAt).toLocaleString('ar-EG')));
        box.appendChild(el('div', 'field-error', 'الاستيراد يستبدل كل البيانات الحالية.'));
        var ok = el('button', 'btn primary small', 'استبدال البيانات');
        ok.type = 'button';
        ok.setAttribute('data-action', 'import-apply');
        box.appendChild(ok);
        ui.pendingImport = r.state;
    }

    function applyImport() {
        if (!ui.pendingImport) return;
        state = ui.pendingImport;
        ui.pendingImport = null;
        save();
        closeSheet();
        renderAll();
        toast('تم الاستيراد');
    }

    /* ============================================================
       الأحداث
       ============================================================ */
    function onAction(action, target) {
        var id = target.getAttribute('data-id');
        switch (action) {
            case 'sheet-close': closeSheet(); break;
            case 'material-new': openMaterialSheet(null); break;
            case 'material-edit': openMaterialSheet(id); break;
            case 'material-calibrate': openMaterialSheet(id, { focusCalib: true }); break;
            case 'material-save': saveMaterial(id); break;
            case 'material-delete': deleteMaterial(id); break;
            case 'material-restore': {
                var m = findMaterial(id);
                if (m) { m.archived = false; save(); renderMaterials(); toast('رجعت'); }
                break;
            }
            case 'calib-mode': {
                ui.calibMode = target.getAttribute('data-mode');
                var cups = document.getElementById('wrap-cups');
                var pc = document.getElementById('wrap-percup');
                if (cups) cups.hidden = ui.calibMode !== 'yield';
                if (pc) pc.hidden = ui.calibMode !== 'density';
                var segBtns = els.sheetBody.querySelectorAll('[data-action="calib-mode"]');
                Array.prototype.forEach.call(segBtns, function (b) {
                    b.setAttribute('aria-pressed', b.getAttribute('data-mode') === ui.calibMode ? 'true' : 'false');
                });
                updateMaterialPreview({ kind: document.getElementById('f-kind').value });
                break;
            }
            case 'mat-filter':
                ui.matFilter = target.getAttribute('data-filter');
                renderMaterials();
                break;
            case 'filter-missing':
                ui.matFilter = 'missing';
                setTab('materials');
                break;
            case 'calibrate-start': {
                var first = activeMaterials().filter(function (m) { return m.kind !== 'count' && !(m.calib && m.calib.calibratedAt); })[0];
                if (first) openMaterialSheet(first.id, { focusCalib: true });
                break;
            }
            case 'bulk-open': openBulkSheet(); break;
            case 'bulk-save': saveBulk(); break;
            case 'recipe-new': openRecipeSheet(null); break;
            case 'recipe-edit': openRecipeSheet(id); break;
            case 'recipe-save': saveRecipe(id); break;
            case 'recipe-delete': deleteRecipe(id); break;
            case 'recipe-price':
                ui.pricing.recipeId = id;
                setTab('pricing');
                break;
            case 'recipe-add-line': {
                var wrap = document.getElementById('r-lines');
                var idx = wrap.querySelectorAll('.line-row').length;
                wrap.appendChild(recipeLineRow({ materialId: '', qty: '', unit: 'كباية' }, idx));
                updateRecipeTotal();
                break;
            }
            case 'recipe-del-line': {
                var row = target.closest('.line-row');
                if (row) row.remove();
                updateRecipeTotal();
                break;
            }
            case 'scale-mode':
                ui.pricing.scaleMode = target.getAttribute('data-mode');
                renderPricing();
                break;
            case 'profit-mode':
                state.settings.profitMode = target.getAttribute('data-mode');
                save();
                renderPricing();
                break;
            case 'quote-save': saveQuote(); break;
            case 'quote-delete':
                state.quotes = state.quotes.filter(function (q) { return q.id !== id; });
                save();
                renderQuotes();
                break;
            case 'copy-internal': copyText(internalSummaryText(), 'الملخص الداخلي'); break;
            case 'copy-customer': copyText(customerSummaryText(), 'عرض العميل'); break;
            case 'backup-open': openBackupSheet(); break;
            case 'export-download': doExportDownload(); break;
            case 'export-text': showCopySheet(Store.exportPayload(state), 'نص النسخة الاحتياطية'); break;
            case 'import-preview': previewImport(); break;
            case 'import-apply': applyImport(); break;
            case 'persist-request': {
                Store.requestPersist().then(function (ok) {
                    toast(ok ? 'المتصفح وافق على التخزين الدائم' : 'المتصفح ما وعد — صدّري نسخة');
                });
                break;
            }
            case 'install-dismiss':
                state.settings.installHintDismissed = true;
                save();
                renderAlerts();
                break;
            case 'goto-materials': setTab('materials'); break;
        }
    }

    function bindEvents() {
        document.addEventListener('click', function (e) {
            var target = e.target.closest('[data-action]');
            if (!target) return;
            var action = target.getAttribute('data-action');
            if (target.type === 'button' || target.tagName === 'BUTTON') e.preventDefault();
            onAction(action, target);
        });

        document.addEventListener('click', function (e) {
            var tabBtn = e.target.closest('[data-tab]');
            if (tabBtn) setTab(tabBtn.getAttribute('data-tab'));
        });

        els.sheetBackdrop.addEventListener('click', function (e) {
            if (e.target === els.sheetBackdrop) closeSheet();
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !els.sheetBackdrop.hidden) closeSheet();
        });

        // إدخال: تحديث المعاينة والسعر بدون إعادة رسم الحقول
        document.addEventListener('input', function (e) {
            var t = e.target;
            if (!t || !t.id) {
                if (t && t.hasAttribute && t.hasAttribute('data-line-qty')) updateRecipeTotal();
                return;
            }
            var id = t.id;

            if (ui.sheet === 'material' && /^f-(name|kind|packlabel|price|qty|unit|cups|percup|spoon)$/.test(id)) {
                updateMaterialPreview({ kind: document.getElementById('f-kind').value });
                return;
            }
            if (ui.sheet === 'recipe' && /^r-(name|pieces|pan)$/.test(id)) {
                updateRecipeTotal();
                return;
            }
            if (id === 'p-recipe') {
                ui.pricing.recipeId = t.value;
                computePricing();
                return;
            }
            if (id === 'p-scale-custom') {
                ui.pricing.scaleCustom = t.value;
                computePricing();
                return;
            }
            var map = {
                'p-waste': ['wastePct'],
                'p-fail': ['failPct'],
                'p-packaging': ['packaging'],
                'p-delivery': ['delivery'],
                'p-minutes': ['laborMinutes'],
                'p-rate': ['laborRate'],
                'p-profit': ['profitPct']
            };
            if (map[id]) {
                state.settings[map[id][0]] = t.value;
                computePricing();
                return;
            }
            var energyMap = {
                'p-kw': 'ovenKw',
                'p-hours': 'hours',
                'p-recharge': 'rechargeAmount',
                'p-units': 'rechargeUnits',
                'p-kwh-rate': 'rateOverride'
            };
            if (energyMap[id]) {
                state.settings.energy[energyMap[id]] = t.value;
                computePricing();
            }
        });

        document.addEventListener('change', function (e) {
            var t = e.target;
            if (!t || !t.id) return;
            if (t.id === 'f-kind') {
                var kind = t.value;
                var unitSel = document.getElementById('f-unit');
                var allowed = kind === 'weight' ? ['كجم', 'جم'] : kind === 'volume' ? ['لتر', 'مل'] : ['حبة'];
                Array.prototype.forEach.call(unitSel.options, function (o) {
                    o.hidden = allowed.indexOf(o.value) === -1;
                });
                if (allowed.indexOf(unitSel.value) === -1) unitSel.value = allowed[0];
                var cups = document.getElementById('wrap-cups');
                var pc = document.getElementById('wrap-percup');
                if (cups) cups.hidden = kind === 'count' || ui.calibMode !== 'yield';
                if (pc) pc.hidden = kind === 'count' || ui.calibMode !== 'density';
                updateMaterialPreview({ kind: kind });
                return;
            }
            if (t.id === 'f-unit' || t.id === 'f-price' || t.id === 'f-qty') {
                updateMaterialPreview({ kind: document.getElementById('f-kind').value });
                return;
            }
            if (t.id === 'p-rounding') {
                state.settings.rounding = Number(t.value);
                save();
                computePricing();
                return;
            }
            if (t.id === 'import-file' && t.files && t.files[0]) {
                var reader = new FileReader();
                reader.onload = function () {
                    document.getElementById('import-text').value = String(reader.result || '');
                    previewImport();
                };
                reader.readAsText(t.files[0]);
                return;
            }
            if (t.hasAttribute('data-line-material')) {
                var idx = t.getAttribute('data-line-material');
                var mat = findMaterial(t.value);
                var unitSel2 = document.querySelector('[data-line-unit="' + idx + '"]');
                if (unitSel2 && mat) {
                    clear(unitSel2);
                    (Calc.UNITS_BY_KIND[mat.kind] || []).forEach(function (u) {
                        var o = el('option', null, u);
                        o.value = u;
                        unitSel2.appendChild(o);
                    });
                }
                updateRecipeTotal();
            }
            // حفظ إعدادات التسعير عند مغادرة الحقل
            if (/^p-/.test(t.id) || t.id === 'p-recipe') save();
        });
    }

    function renderAll() {
        renderAlerts();
        if (ui.tab === 'materials') renderMaterials();
        if (ui.tab === 'recipes') renderRecipes();
        if (ui.tab === 'pricing') renderPricing();
    }

    /* ---------------- الإقلاع ---------------- */
    function boot() {
        els.alerts = document.getElementById('alerts');
        els.materialsList = document.getElementById('materials-list');
        els.recipesList = document.getElementById('recipes-list');
        els.pricingTop = document.getElementById('pricing-top');
        els.pricingForm = document.getElementById('pricing-form');
        els.pricingSummary = document.getElementById('pricing-summary');
        els.quotesList = document.getElementById('quotes-list');
        els.quotesCount = document.getElementById('quotes-count');
        els.sheetBackdrop = document.getElementById('sheet-backdrop');
        els.sheetTitle = document.getElementById('sheet-title');
        els.sheetBody = document.getElementById('sheet-body');
        els.sheetFoot = document.getElementById('sheet-foot');
        els.toast = document.getElementById('toast');

        var loaded = Store.load();
        state = loaded.state;
        if (!loaded.ok) {
            toast(loaded.reason || 'البيانات المحفوظة تالفة — بدأنا بقائمة جديدة');
        }
        if (!state.settings.onboardingDone) {
            state.settings.onboardingDone = true;
            save();
        }

        bindEvents();
        document.getElementById('sheet-close').addEventListener('click', closeSheet);
        setTab('materials');
        renderAlerts();

        if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
            window.addEventListener('load', function () {
                navigator.serviceWorker.register('sw.js').catch(function () { /* بلا شبكة، عادي */ });
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
