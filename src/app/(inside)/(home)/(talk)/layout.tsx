import { Talk } from "@/components/chat/talk";

// Everything here is one screen that follows the address, so opening a conversation never waits for the server.
export default function TalkLayout({ children }: { children: React.ReactNode }) {
  return <><Talk />{children}</>;
}
