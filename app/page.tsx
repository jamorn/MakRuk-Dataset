"use client";

import React, { useState } from "react";
import MakrukLabeler from "@/components/MakrukLabeler";
import DatasetManager from "@/components/DatasetManager";
import type { DatasetItem } from "@/lib/types";

export default function HomePage() {
  const [view, setView] = useState<"labeler" | "manager">("labeler");
  const [editItem, setEditItem] = useState<DatasetItem | null>(null);

  if (view === "manager") {
    return (
      <DatasetManager
        onBack={() => setView("labeler")}
        onEdit={(item) => {
          setEditItem(item);
          setView("labeler");
        }}
      />
    );
  }

  return (
    <MakrukLabeler
      editItem={editItem}
      onClearEdit={() => setEditItem(null)}
      onOpenManager={() => {
        setEditItem(null);
        setView("manager");
      }}
    />
  );
}
