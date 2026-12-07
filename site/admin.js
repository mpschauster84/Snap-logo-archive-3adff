(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const login = $("login");
  const dashboard = $("dashboard");
  const editor = $("editor");
  const file = $("file");
  const preview = $("file-preview");
  const bulkReview = $("bulk-review");
  const renameForm = $("rename-form");
  const renameList = $("rename-list");
  const status = $("admin-status");
  const confirm = $("confirm");
  const fields = ["name", "sort_name", "variant", "credit", "credit_url", "notes"];
  let logos = [];
  let starterLogos = [];
  let current = null;
  let draftId;
  let pendingRemoval = null;
  let previewUrl;
  let bulkQueue = [];
  let bulkRunning = false;

  function showStatus(message, error = false) {
    status.textContent = message;
    status.dataset.error = String(error);
  }

  function showPreview(src) {
    preview.replaceChildren();
    preview.hidden = !src;
    if (!src) return;
    const image = new Image();
    image.src = src;
    image.alt = "Logo preview";
    preview.append(image);
  }

  function updateEditor(item = null) {
    current = item;
    draftId = undefined;
    editor.reset();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    $("form-title").textContent = item ? "Edit logo" : "Add a logo";
    $("save").textContent = item ? "Save changes" : archive.online ? "Publish logo" : "Save to preview";
    $("cancel").hidden = !item;
    file.required = !item;
    $("file-hint").textContent = item ? "Choose a file to replace the current image." : "PNG, JPG, WebP, GIF, or AVIF up to 12 MB.";
    for (const field of fields) editor.elements.namedItem(field).value = item?.[field] || "";
    showPreview(item ? archive.imageUrl(item, true) : "");
  }

  function action(text, label, listener) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button";
    button.textContent = text;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", listener);
    return button;
  }

  function displayNameFromFilename(value) {
    const basename = String(value || "").split(/[\\/]/).pop().replace(/\.[^.]+$/, "");
    return basename.replace(/_/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  }

  function renderList() {
    const list = $("admin-list");
    const items = archive.arrange(logos, $("admin-query").value);
    list.replaceChildren();
    if (!items.length) {
      const message = document.createElement("p");
      message.textContent = logos.length ? "No matching logos." : "No logos yet.";
      list.append(message);
      return;
    }
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "admin-item";
      const thumb = document.createElement("span");
      thumb.className = "image-well";
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src = archive.imageUrl(item, true);
      thumb.append(img);
      const name = document.createElement("strong");
      name.className = "admin-name";
      name.textContent = item.variant ? item.name + " · " + item.variant : item.name;
      row.append(thumb, name,
        action("Edit", "Edit " + name.textContent, () => {
          updateEditor(item);
          $("form-title").focus();
        }),
        action("Remove", "Remove " + name.textContent, () => {
          pendingRemoval = item;
          $("remove-text").textContent = "Remove “" + name.textContent + "” from the archive?";
          confirm.returnValue = "cancel";
          confirm.showModal();
        }));
      list.append(row);
    }
  }

  function renderBulkReview() {
    const list = $("bulk-review-list");
    list.replaceChildren();
    for (const entry of bulkQueue) {
      const row = document.createElement("div");
      row.className = "bulk-review-row";
      const image = new Image();
      image.src = entry.previewUrl;
      image.alt = entry.file.name;
      image.loading = "lazy";
      const fieldsBox = document.createElement("div");
      const filename = document.createElement("small");
      filename.textContent = entry.file.name;
      const label = document.createElement("label");
      label.className = "bulk-review-label";
      label.textContent = "Display name";
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 100;
      input.required = true;
      input.value = entry.name;
      input.addEventListener("input", () => { entry.name = input.value; });
      label.append(input);
      fieldsBox.append(filename, label);
      row.append(image, fieldsBox);
      list.append(row);
    }
    bulkReview.hidden = !bulkQueue.length;
  }

  function renderRenameList() {
    renameList.replaceChildren();
    for (const item of logos) {
      const row = document.createElement("div");
      row.className = "bulk-review-row";
      const image = new Image();
      image.src = archive.imageUrl(item, true);
      image.alt = item.name + " logo";
      image.loading = "lazy";
      const fieldsBox = document.createElement("div");
      const label = document.createElement("label");
      label.className = "bulk-review-label";
      label.textContent = item.name;
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 100;
      input.required = true;
      input.value = item.name;
      input.dataset.id = item.id;
      label.append(input);
      fieldsBox.append(label);
      row.append(image, fieldsBox);
      renameList.append(row);
    }
  }

  async function loadLogos() {
    const next = await archive.list();
    // An object URL may still be displayed in the editor during another logo's removal.
    if (!current) archive.clearImageUrls();
    logos = next;
    const added = new Set(logos.map(item => item.id));
    $("import").hidden = $("starter-note").hidden = !starterLogos.some(item => !added.has(item.id));
    $("repair-names").hidden = !logos.some(item => /^\d+$/.test(String(item.name || "").trim()) &&
      displayNameFromFilename(item.original_name) && !/^\d+$/.test(displayNameFromFilename(item.original_name)));
    renderList();
  }

  async function showDashboard() {
    if (archive.online && !await archive.isOwner()) {
      await archive.endSession().catch(() => {});
      throw new Error("This account does not have owner access.");
    }
    if (archive.online) starterLogos = await archive.readStarters().catch(() => []);
    await loadLogos();
    updateEditor();
    login.hidden = true;
    dashboard.hidden = false;
    $("sign-out").hidden = !archive.online;
  }

  function showLogin() {
    updateEditor();
    login.reset();
    login.hidden = false;
    dashboard.hidden = true;
    $("sign-out").hidden = true;
  }

  async function mutate(work) {
    dashboard.inert = true;
    $("sign-out").disabled = true;
    showStatus("Saving…");
    try {
      const message = await work();
      try {
        await loadLogos();
        showStatus(message);
      } catch {
        showStatus(message + " Reload the page to refresh the list.", true);
      }
    } catch (error) {
      if (archive.online && !archive.hasSession()) showLogin();
      showStatus(error.message || "The change could not be saved.", true);
    } finally {
      dashboard.inert = false;
      $("sign-out").disabled = false;
    }
  }

  file.addEventListener("change", () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const selected = file.files[0];
    previewUrl = selected?.type.startsWith("image/") ? URL.createObjectURL(selected) : undefined;
    showPreview(previewUrl || (current ? archive.imageUrl(current, true) : ""));
    const name = editor.elements.namedItem("name");
    if (selected && !current && !name.value.trim()) {
      name.value = selected.name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim().slice(0, 100);
    }
  });
  $("cancel").addEventListener("click", () => { updateEditor(); $("form-title").focus(); });
  $("admin-query").addEventListener("input", renderList);

  $("repair-names").addEventListener("click", () => {
    const candidates = logos.map(item => ({
      item,
      name: displayNameFromFilename(item.original_name),
    })).filter(({ item, name }) =>
      /^\d+$/.test(String(item.name || "").trim()) && name && !/^\d+$/.test(name)
    );
    if (!candidates.length) {
      showStatus("No numbered titles with descriptive filenames were found.", true);
      return;
    }
    if (!window.confirm("Replace " + candidates.length + " number-only title" +
        (candidates.length === 1 ? "" : "s") + " with names from the uploaded filenames?")) return;
    void mutate(async () => {
      for (const { item, name } of candidates) {
        const data = Object.fromEntries(fields.map(field => [field, item[field] || ""]));
        data.name = name;
        await archive.save(data, null, item);
      }
      return "Updated " + candidates.length + (candidates.length === 1 ?
        " title from its uploaded filename." : " titles from their uploaded filenames.");
    });
  });

  editor.addEventListener("submit", event => {
    event.preventDefault();
    const values = new FormData(editor);
    const data = Object.fromEntries(fields.map(field => [field, values.get(field).trim()]));
    const selection = file.files[0];
    if (!data.name) {
      showStatus("Enter a display name.", true);
      editor.elements.namedItem("name").focus();
      return;
    }
    if (data.credit_url && !archive.safeLink(data.credit_url)) {
      showStatus("Enter a credit link that starts with https:// or http://.", true);
      editor.elements.namedItem("credit_url").focus();
      return;
    }
    void mutate(async () => {
      const image = selection ? await archive.prepareImage(selection) : null;
      if (!current) draftId ??= crypto.randomUUID();
      const cleaned = await archive.save(data, image, current, draftId);
      const verb = current || !archive.online ? "Saved" : "Published";
      updateEditor();
      return verb + " “" + data.name + "”." + (cleaned ? "" : " Old image files could not be removed from storage.");
    });
  });

  confirm.addEventListener("close", () => {
    const item = pendingRemoval;
    pendingRemoval = null;
    if (confirm.returnValue !== "remove" || !item) return;
    void mutate(async () => {
      const cleaned = await archive.remove(item);
      if (current?.id === item.id) updateEditor();
      return "Removed “" + item.name + "”." + (cleaned ? "" : " The image files could not be removed from storage.");
    });
  });

  $("import").addEventListener("click", () => {
    void mutate(async () => {
      const present = new Set(logos.map(item => item.id));
      let imported = 0;
      for (const item of starterLogos.filter(item => !present.has(item.id))) {
        try {
          const images = await Promise.all([item.asset, item.thumbnail].map(async path => {
            const response = await fetch(path);
            if (!response.ok) throw new Error("A starter image could not be loaded.");
            return response.blob();
          }));
          const original = new File([images[0]], item.original_name, { type: item.mime_type });
          const data = Object.fromEntries(fields.map(field => [field, item[field]]));
          await archive.save(data, { file: original, preview: images[1] }, null, item.id);
          imported += 1;
        } catch (error) {
          try { await loadLogos(); } catch {}
          throw new Error(imported + " added before import stopped. " + error.message + " Reload before retrying.");
        }
      }
      return "Imported " + imported + (imported === 1 ? " logo." : " logos.");
    });
  });

  login.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(login);
    const submit = login.querySelector("button");
    submit.disabled = true;
    showStatus("Signing in…");
    try {
      await archive.beginSession("", values.get("password"));
      login.reset();
      await showDashboard();
      showStatus("");
    } catch (error) {
      login.elements.namedItem("password").value = "";
      showStatus(error.message || "Could not sign in.", true);
    } finally {
      submit.disabled = false;
    }
  });


  $("bulk-files").addEventListener("change", () => {
    for (const entry of bulkQueue) URL.revokeObjectURL(entry.previewUrl);
    bulkQueue = Array.from($("bulk-files").files, file => ({
      file,
      id: crypto.randomUUID(),
      done: false,
      name: displayNameFromFilename(file.name),
      previewUrl: URL.createObjectURL(file),
    }));
    $("bulk-status").textContent = bulkQueue.length ?
      bulkQueue.length + " logos selected. Check the displayed names before uploading." : "";
    $("bulk-submit").textContent = "Upload selected logos";
    renderBulkReview();
  });
  $("bulk-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (bulkRunning) return;
    if (!bulkQueue.length) {
      $("bulk-status").textContent = "Choose one or more logo images first.";
      return;
    }
    if (bulkQueue.some(entry => !entry.name.trim())) {
      $("bulk-status").textContent = "Enter a display name for every image before uploading.";
      return;
    }
    bulkRunning = true;
    dashboard.inert = true;
    $("sign-out").disabled = true;
    const report = $("bulk-status");
    try {
      for (let i = 0; i < bulkQueue.length; i++) {
        const entry = bulkQueue[i];
        if (entry.done) continue;
        report.textContent = "Uploading " + (i + 1) + " of " + bulkQueue.length + " — " + entry.name.trim();
        const data = { name: entry.name.trim().slice(0, 100), sort_name: "", variant: "", credit: $("bulk-credit").value.trim(), credit_url: "", notes: "" };
        entry.image ||= await archive.prepareImage(entry.file);
        await archive.save(data, entry.image, null, entry.id);
        entry.done = true;
        entry.image = null;
      }
      report.textContent = "Published " + bulkQueue.length + " logos.";
      for (const entry of bulkQueue) URL.revokeObjectURL(entry.previewUrl);
      bulkQueue = [];
      $("bulk-form").reset();
      $("bulk-submit").textContent = "Upload selected logos";
      renderBulkReview();
      await loadLogos();
    } catch (error) {
      const published = bulkQueue.filter(entry => entry.done).length;
      report.textContent = published + " published. Upload stopped. " + error.message;
      $("bulk-submit").textContent = "Resume upload";
      await loadLogos().catch(() => {});
    } finally {
      bulkRunning = false;
      dashboard.inert = false;
      $("sign-out").disabled = false;
    }
  });

  $("toggle-rename").addEventListener("click", () => {
    renameForm.hidden = !renameForm.hidden;
    $("toggle-rename").textContent = renameForm.hidden ? "Rename multiple logos" : "Hide title editor";
    if (!renameForm.hidden) renderRenameList();
  });
  $("cancel-renames").addEventListener("click", () => {
    renameForm.hidden = true;
    $("toggle-rename").textContent = "Rename multiple logos";
  });
  renameForm.addEventListener("submit", event => {
    event.preventDefault();
    const entered = new Map(Array.from(renameList.querySelectorAll("input[data-id]"), input => [input.dataset.id, input.value.trim()]));
    if (Array.from(entered.values()).some(name => !name)) {
      showStatus("Every logo needs a display name.", true);
      return;
    }
    const changes = logos.filter(item => entered.get(item.id) !== item.name)
      .map(item => ({ item, name: entered.get(item.id) }));
    if (!changes.length) {
      showStatus("No title changes to save.");
      renameForm.hidden = true;
      $("toggle-rename").textContent = "Rename multiple logos";
      return;
    }
    void mutate(async () => {
      for (const { item, name } of changes) {
        const data = Object.fromEntries(fields.map(field => [field, item[field] || ""]));
        data.name = name.slice(0, 100);
        await archive.save(data, null, item);
      }
      renameForm.hidden = true;
      $("toggle-rename").textContent = "Rename multiple logos";
      return "Saved " + changes.length + (changes.length === 1 ? " title." : " titles.");
    });
  });

  $("sign-out").addEventListener("click", async () => {
    $("sign-out").disabled = true;
    dashboard.inert = true;
    try {
      await archive.endSession();
      showStatus("Signed out.");
    } catch {
      showStatus("Signed out in this browser. The server could not confirm session revocation.", true);
    } finally {
      showLogin();
      $("sign-out").disabled = false;
      dashboard.inert = false;
    }
  });

  async function initialize() {
    $("local-note").hidden = archive.online;
    if (archive.online && !await archive.isOwner()) {
      showLogin();
      return;
    }
    try { await showDashboard(); }
    catch (error) {
      if (archive.online) showLogin();
      showStatus(error.message, true);
    }
  }

  void initialize();
})();
