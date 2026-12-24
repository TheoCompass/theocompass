"use client";
import { useState } from "react";
import type { WrittenSourceStrength } from "../../_source-refs";
export function useCitationDraft(
  fields: Array<{ value: string; label: string }> | undefined,
  defaultField: string | undefined,
) {
  const [adding, setAdding] = useState(false);
  const [citation, setCitation] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [retrievedAt, setRetrievedAt] = useState("");
  const [inferred, setInferred] = useState(false);
  const [strength, setStrength] = useState<WrittenSourceStrength>("secondary");
  const [fieldName, setFieldName] = useState(defaultField ?? "");
  const dirty =
    adding &&
    (citation.trim() !== "" ||
      description.trim() !== "" ||
      url.trim() !== "" ||
      retrievedAt !== "" ||
      inferred ||
      (fields !== undefined && fieldName !== (defaultField ?? "")));
  function reset(): void {
    setCitation("");
    setDescription("");
    setUrl("");
    setRetrievedAt("");
    setInferred(false);
    setStrength("secondary");
    setFieldName(defaultField ?? "");
  }
  function toggleInferred(checked: boolean): void {
    setInferred(checked);
    setStrength("secondary");
    if (checked) setUrl("");
  }
  return {
    adding,
    setAdding,
    citation,
    setCitation,
    description,
    setDescription,
    url,
    setUrl,
    retrievedAt,
    setRetrievedAt,
    inferred,
    strength,
    setStrength,
    fieldName,
    setFieldName,
    dirty,
    reset,
    toggleInferred,
  };
}
