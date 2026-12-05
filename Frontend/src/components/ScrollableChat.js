import { Avatar } from "@chakra-ui/avatar";
import { Tooltip } from "@chakra-ui/tooltip";
import ScrollableFeed from "react-scrollable-feed";
import { isLastMessage, isSameSender, isSameSenderMargin, isSameUser } from "../config/ChatLogics";
import { useChatState } from "../Context/ChatProvider";

const IMAGE_PATH = /\.(jpe?g|png|gif|webp)$/i;
const BARE_DOMAIN = /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/;

// Returns a safe http(s) URL for a single-word message, or null. Anything
// else (including javascript: URLs) is rendered as plain text.
function toUrl(text) {
  if (/\s/.test(text)) return null;
  const candidate = /^https?:\/\//i.test(text)
    ? text
    : BARE_DOMAIN.test(text)
      ? `https://${text}`
      : null;
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function MessageBody({ text }) {
  const url = toUrl(text);
  if (!url) return text;
  return (
    <a href={url.href} target="_blank" rel="noreferrer">
      {IMAGE_PATH.test(url.pathname) ? (
        <img
          src={url.href}
          alt="Shared media"
          style={{ maxWidth: "100%" }}
          width="400px"
          height="400px"
        />
      ) : (
        text
      )}
    </a>
  );
}

const ScrollableChat = ({ messages }) => {
  const { user } = useChatState();

  return (
    <ScrollableFeed>
      {messages &&
        messages.map((m, i) => (
          <div style={{ display: "flex" }} key={m._id}>
            {(isSameSender(messages, m, i, user._id) || isLastMessage(messages, i, user._id)) && (
              <Tooltip label={m.sender.name} placement="bottom-start" hasArrow>
                <Avatar
                  mt="7px"
                  mr={1}
                  size="sm"
                  cursor="pointer"
                  name={m.sender.name}
                  src={m.sender.profileimage}
                />
              </Tooltip>
            )}
            <span
              style={{
                backgroundColor: `${m.sender._id === user._id ? "#BEE3F8" : "#B9F5D0"}`,
                marginLeft: isSameSenderMargin(messages, m, i, user._id),
                marginTop: isSameUser(messages, m, i, user._id) ? 3 : 10,
                borderRadius: "20px",
                padding: "5px 15px",
                maxWidth: "75%",
              }}
            >
              <MessageBody text={m.message} />
            </span>
          </div>
        ))}
    </ScrollableFeed>
  );
};

export default ScrollableChat;
