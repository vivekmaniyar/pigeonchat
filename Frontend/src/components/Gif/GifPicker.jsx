import {
  IconButton,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  useDisclosure,
} from "@chakra-ui/react";
import { SearchContextManager } from "@giphy/react-components";
import { AiOutlineGif } from "react-icons/ai";
import { GIPHY_API_KEY } from "../../config/api";
import Gifmodal from "./gifmodal";

// Button that opens the Giphy search; picking a GIF calls onGifClick(gif, event).
const GifPicker = ({ onGifClick }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();

  return (
    <>
      <IconButton aria-label="Send a GIF" icon={<AiOutlineGif />} onClick={onOpen} />
      <Modal size="lg" onClose={onClose} isOpen={isOpen} isCentered>
        <ModalOverlay />
        <ModalContent h="410px">
          <ModalHeader fontSize="40px" fontFamily="Work sans" d="flex" justifyContent="center">
            Gif Search
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody d="flex" flexDir="column" alignItems="center" justifyContent="space-between">
            <SearchContextManager apiKey={GIPHY_API_KEY}>
              <Gifmodal onGifClick={onGifClick} />
            </SearchContextManager>
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  );
};

export default GifPicker;
