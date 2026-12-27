type SaveFile = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{
  createWritable(): Promise<{
    write(data: Blob): Promise<void>;
    close(): Promise<void>;
  }>;
}>;

/** Asks where a file should go. Resolves to what happened, or to nothing when
 * the person changed their mind. */
export async function saveFile(name: string, description: string, data: Blob) {
  const pick = (window as unknown as { showSaveFilePicker?: SaveFile })
    .showSaveFilePicker;
  if (pick) {
    try {
      const file = await pick({
        suggestedName: name,
        types: [
          {
            description,
            accept: { [data.type]: [name.slice(name.lastIndexOf("."))] },
          },
        ],
      });
      const out = await file.createWritable();
      await out.write(data);
      await out.close();
      return "Saved.";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "";
      throw error;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return "Saved in your Downloads folder.";
}
