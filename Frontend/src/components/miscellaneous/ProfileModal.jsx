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
  Image,
} from "@chakra-ui/react";
import { Children, cloneElement } from "react";
import GifPicker from "../Gif/GifPicker";

const ProfileModal = ({ user, children, onImageUpload, onGifClick, onVideoCall }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();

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
            <GifPicker onGifClick={onGifClick} />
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
    </>
  );
};

export default ProfileModal;
