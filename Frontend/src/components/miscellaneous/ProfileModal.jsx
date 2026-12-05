import { PhoneIcon, ViewIcon, AttachmentIcon } from "@chakra-ui/icons";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Button,
  useDisclosure,
  IconButton,
  Text,
  Icon,
  Image,
} from "@chakra-ui/react";
import Gifmodal from "../Gif/gifmodal";
import { AiOutlineGif } from "react-icons/ai";
import { SearchContextManager } from "@giphy/react-components";
import { Children, cloneElement } from "react";
import { GIPHY_API_KEY } from "../../config/api";

const ProfileModal = ({ user, children, onImageUpload, onGifClick, onVideoCall }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  //useDisclosure for gifmodal
  const { isOpen: isOpenGif, onOpen: onOpenGif, onClose: onCloseGif } = useDisclosure();

  const handleImageUpload = () => {
    onImageUpload.open();
    onClose();
  };

  return (
    <>
      {children ? (
        cloneElement(Children.only(children), { onClick: onOpen })
      ) : (
        <>
          <div style={{ display: "flex", columnGap: "10px", justifyContent: "space-between" }}>
            <IconButton aria-label="View profile" onClick={onOpen} icon={<ViewIcon />} />
            <IconButton aria-label="Start video call" onClick={onVideoCall} icon={<PhoneIcon />} />
            <IconButton
              aria-label="Send an image"
              icon={<AttachmentIcon />}
              onClick={handleImageUpload}
            />
            <Icon as={AiOutlineGif} onClick={onOpenGif} style={{ cursor: "pointer" }} />
          </div>
        </>
      )}
      <Modal size="lg" onClose={onClose} isOpen={isOpen} isCentered>
        <ModalOverlay />
        <ModalContent h="410px">
          <ModalHeader fontSize="40px" fontFamily="Work sans" d="flex" justifyContent="center">
            {user.name}
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody d="flex" flexDir="column" alignItems="center" justifyContent="space-between">
            <Image borderRadius="full" boxSize="150px" src={user.profileimage} alt={user.name} />
            <Text fontSize={{ base: "28px", md: "30px" }} fontFamily="Work sans">
              Email: {user.email}
            </Text>
          </ModalBody>
          <ModalFooter>
            <Button onClick={onClose}>Close</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      <Modal size="lg" onClose={onCloseGif} isOpen={isOpenGif} isCentered>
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

export default ProfileModal;
