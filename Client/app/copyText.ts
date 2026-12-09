import toast from "react-hot-toast";

export async function copyText(text: string, label: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
    await navigator.clipboard.writeText(text);
    toast.success(`${label.charAt(0).toUpperCase()}${label.slice(1)} copied`);
    return true;
  } catch {
    toast.error(`Couldn't copy the ${label}`);
    return false;
  }
}
