import React, { useRef, useState } from "react";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  Label,
  Muted,
  swal,
} from "../../components/ui";
import { TaskSelect, TaskSheet } from "./controls";
import { saveTaskCategory, saveTaskSubCategory } from "../../services/tasks";
import type { Category, SubCategory } from "./model";
export function CategoryManager({
  categories,
  subCategories,
  onSaved,
  renderTrigger,
}: {
  categories: Category[];
  subCategories: SubCategory[];
  onSaved: () => Promise<void>;
  renderTrigger?: (open: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false),
    [kind, setKind] = useState("category"),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [categoryId, setCategoryId] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const pending = useRef(false);
  async function save() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (kind === "category") await saveTaskCategory(name, description);
      else await saveTaskSubCategory(name, categoryId);
      setName("");
      setDescription("");
      const successMsg = kind === "category" ? "Category saved successfully." : "Subcategory saved successfully.";
      setMessage(successMsg);
      swal.success("Success", successMsg);
      await onSaved();
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : "Could not save category.";
      setError(errMsg);
      swal.error("Save Failed", errMsg);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function handleConfirmSave() {
    if (!name.trim()) {
      swal.warning("Name Required", `Please enter a ${kind} name.`);
      return;
    }
    if (kind === "subcategory" && !categoryId) {
      swal.warning("Parent Category Required", "Please select a parent category.");
      return;
    }
    swal.confirm({
      title: `Save ${kind === "category" ? "Category" : "Subcategory"}?`,
      text: `Do you want to save ${kind} "${name.trim()}"?`,
      confirmButtonText: "Yes, Save",
      cancelButtonText: "Cancel",
      onConfirm: () => void save(),
    });
  }
  return (
    <>
      {renderTrigger ? (
        renderTrigger(() => {
          setError("");
          setMessage("");
          setOpen(true);
        })
      ) : (
        <Button
          title="Manage categories"
          icon="albums-outline"
          secondary
          onPress={() => {
            setError("");
            setMessage("");
            setOpen(true);
          }}
        />
      )}
      <TaskSheet
        title="Task categories"
        visible={open}
        onClose={() => {
          if (!pending.current) setOpen(false);
        }}
      >
        <Card>
          <TaskSelect
            label="Create"
            value={kind}
            options={[
              { value: "category", label: "Category" },
              { value: "subcategory", label: "Subcategory" },
            ]}
            disabled={busy}
            onChange={(value) => {
              setKind(value);
              setName("");
              setError("");
              setMessage("");
            }}
          />
          {kind === "subcategory" ? (
            <TaskSelect
              label="Parent category"
              value={String(categoryId)}
              options={categories
                .filter((c) => c.active)
                .map((c) => ({ value: String(c.id), label: c.name }))}
              disabled={busy}
              onChange={(value) => setCategoryId(Number(value))}
            />
          ) : null}
          <Field
            label={kind === "category" ? "Category name" : "Subcategory name"}
            value={name}
            onChangeText={setName}
            editable={!busy}
          />
          {kind === "category" ? (
            <Field
              label="Category description"
              value={description}
              onChangeText={setDescription}
              multiline
              editable={!busy}
            />
          ) : null}
          <ErrorNotice message={error} />
          {message ? <Muted>{message}</Muted> : null}
          <Button
            title={kind === "category" ? "Save category" : "Save subcategory"}
            busy={busy}
            onPress={handleConfirmSave}
          />
        </Card>
        {categories.map((category) => (
          <Card key={category.id}>
            <Label>
              {category.name}
              {category.active ? "" : " (inactive)"}
            </Label>
            {category.description ? (
              <Muted>{category.description}</Muted>
            ) : null}
            <Muted>
              {subCategories
                .filter((sub) => sub.categoryId === category.id)
                .map((sub) => sub.name)
                .join(" / ") || "No subcategories"}
            </Muted>
          </Card>
        ))}
      </TaskSheet>
    </>
  );
}
