import { FormControl } from "@chakra-ui/form-control";
import { Input } from "@chakra-ui/input";
import LottieModule from "react-lottie";
import animationData from "../animations/typing.json";

// CommonJS package compiled by Babel: under ESM interop the default import is
// module.exports, so the component sits on its `default` property.
const Lottie = LottieModule.default ?? LottieModule;

const typingAnimation = {
  loop: true,
  autoplay: true,
  animationData,
  rendererSettings: {
    preserveAspectRatio: "xMidYMid slice",
  },
};

// Message input with the "someone is typing" animation above it. Enter sends.
const MessageComposer = ({ value, onChange, onKeyDown, isTyping }) => (
  <FormControl onKeyDown={onKeyDown} id="new-message" isRequired mt={3}>
    {isTyping && (
      <div>
        <Lottie options={typingAnimation} width={70} style={{ marginBottom: 15, marginLeft: 0 }} />
      </div>
    )}
    <Input
      variant="filled"
      bg="#E0E0E0"
      placeholder="Enter a message.."
      value={value}
      onChange={onChange}
    />
  </FormControl>
);

export default MessageComposer;
