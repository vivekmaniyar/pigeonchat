import { Button } from "@chakra-ui/button";
import { FormControl, FormLabel } from "@chakra-ui/form-control";
import { Input, InputGroup, InputRightElement } from "@chakra-ui/input";
import { VStack } from "@chakra-ui/layout";
import { useToast } from "@chakra-ui/toast";
import { api, errorMessage } from "../../config/api";
import { useChatState } from "../../Context/ChatProvider";
import { useState } from "react";
import { useHistory } from "react-router";

const Signup = () => {
  const [show, setShow] = useState(false);
  const handleClick = () => setShow(!show);
  const toast = useToast();
  const history = useHistory();
  const { setUser } = useChatState();

  const [name, setName] = useState("");
  const [username, setusername] = useState("");
  const [email, setEmail] = useState("");
  const [confirmpassword, setConfirmpassword] = useState("");
  const [password, setPassword] = useState("");
  const [profileimage, setprofileimage] = useState();
  // Busy while the form is submitting or the profile image is uploading.
  const [loading, setLoading] = useState(false);

  const notify = (title, status) =>
    toast({ title, status, duration: 5000, isClosable: true, position: "bottom" });

  const submitHandler = async () => {
    if (!name || !username || !email || !password || !confirmpassword) {
      notify("Please Fill all the Fields", "warning");
      return;
    }
    if (password !== confirmpassword) {
      notify("Passwords Do Not Match", "warning");
      return;
    }

    let data;
    setLoading(true);
    try {
      ({ data } = await api.post("/users/register", {
        name,
        username,
        email,
        password,
        profileimage,
      }));
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: errorMessage(error),
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      return;
    } finally {
      setLoading(false);
    }

    notify("Registration Successful", "success");
    // Navigating unmounts this form, so it comes after its last state update.
    setUser(data);
    history.push("/chats");
  };

  const postDetails = async (file) => {
    if (!file || (file.type !== "image/jpeg" && file.type !== "image/png")) {
      notify("Please Select an Image!", "warning");
      return;
    }

    const form = new FormData();
    form.append("file", file);
    form.append("upload_preset", "wedlancer_image_upload");
    form.append("cloud_name", "dvml1uyhb");
    setLoading(true);
    try {
      const res = await fetch("https://api.cloudinary.com/v1_1/dvml1uyhb/image/upload", {
        method: "post",
        body: form,
      });
      if (!res.ok) throw new Error(`Image upload failed (${res.status})`);
      const uploaded = await res.json();
      setprofileimage(uploaded.secure_url.toString());
    } catch {
      notify("Image upload failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <VStack spacing="5px">
      <FormControl id="signup-name" isRequired>
        <FormLabel>Name</FormLabel>
        <Input
          placeholder="Enter Your Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </FormControl>
      <FormControl id="signup-username" isRequired>
        <FormLabel>Username</FormLabel>
        <Input
          placeholder="Enter Your username"
          value={username}
          onChange={(e) => setusername(e.target.value)}
        />
      </FormControl>
      <FormControl id="signup-email" isRequired>
        <FormLabel>Email Address</FormLabel>
        <Input
          type="email"
          placeholder="Enter Your Email Address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormControl>
      <FormControl id="signup-password" isRequired>
        <FormLabel>Password</FormLabel>
        <InputGroup size="md">
          <Input
            type={show ? "text" : "password"}
            placeholder="Enter Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <InputRightElement width="4.5rem">
            <Button h="1.75rem" size="sm" onClick={handleClick}>
              {show ? "Hide" : "Show"}
            </Button>
          </InputRightElement>
        </InputGroup>
      </FormControl>
      <FormControl id="signup-confirm-password" isRequired>
        <FormLabel>Confirm Password</FormLabel>
        <InputGroup size="md">
          <Input
            type={show ? "text" : "password"}
            placeholder="Confirm password"
            value={confirmpassword}
            onChange={(e) => setConfirmpassword(e.target.value)}
          />
          <InputRightElement width="4.5rem">
            <Button h="1.75rem" size="sm" onClick={handleClick}>
              {show ? "Hide" : "Show"}
            </Button>
          </InputRightElement>
        </InputGroup>
      </FormControl>
      <FormControl id="signup-pic">
        <FormLabel>Upload your profileimage</FormLabel>
        <Input
          type="file"
          p={1.5}
          accept="image/*"
          onChange={(e) => postDetails(e.target.files[0])}
        />
      </FormControl>
      <Button
        colorScheme="blue"
        width="100%"
        style={{ marginTop: 15 }}
        onClick={submitHandler}
        isLoading={loading}
      >
        Sign Up
      </Button>
    </VStack>
  );
};

export default Signup;
