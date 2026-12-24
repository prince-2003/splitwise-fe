import { copyToClipboard } from "@/lib/clipboard";
import { useAppStore } from "@/store";
import { useEffect, useState } from "react";

/** The group's invite link: loading, copying and resetting it. */
export function useInviteLink(groupId: string | null) {
  const { fetchInviteLink, getInviteExpiry, rotateInviteLink, pushToast } =
    useAppStore();
  const [link, setLink] = useState("");
  const [linkExpiresAt, setLinkExpiresAt] = useState<string | null>(null);
  const [loadingLink, setLoadingLink] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!groupId) {
      setLink("");
      setLinkExpiresAt(null);
      setCopied(false);
      return;
    }
    let active = true;
    setCopied(false);
    setLoadingLink(true);
    fetchInviteLink(groupId)
      .then((url) => {
        if (!active) return;
        setLink(url);
        setLinkExpiresAt(getInviteExpiry(groupId));
      })
      .catch(() => {
        if (active) setLink(`${window.location.origin}/?group=${groupId}`);
      })
      .finally(() => {
        if (active) setLoadingLink(false);
      });

    return () => {
      active = false;
    };
  }, [groupId, fetchInviteLink, getInviteExpiry]);

  const handleCopy = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    if (!ok) {
      pushToast("Could not copy invite link automatically", "error");
      return;
    }
    setCopied(true);
    pushToast("Invite link copied", "success");
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleRotate = async () => {
    if (!groupId) return;
    setRotating(true);
    try {
      const nextUrl = await rotateInviteLink(groupId);
      setLink(nextUrl);
      setLinkExpiresAt(getInviteExpiry(groupId));
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Failed to reset link",
        "error"
      );
    } finally {
      setRotating(false);
    }
  };

  return {
    link,
    linkExpiresAt,
    loadingLink,
    rotating,
    copied,
    handleCopy,
    handleRotate,
  };
}
