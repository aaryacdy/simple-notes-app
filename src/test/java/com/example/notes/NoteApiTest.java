package com.example.notes;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Runs against PostgreSQL in Docker (Testcontainers) with S3 disabled, so tests need no AWS account. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
class NoteApiTest {

    @Autowired
    MockMvc mvc;

    @Test
    void crudFlow() throws Exception {
        String created = mvc.perform(post("/api/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Learn EC2\",\"content\":\"t3.micro\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Learn EC2"))
                .andReturn().getResponse().getContentAsString();
        String id = created.replaceAll(".*\"id\":(\\d+).*", "$1");

        mvc.perform(put("/api/notes/" + id).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Learn RDS\",\"content\":\"db.t4g.micro\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Learn RDS"));

        mvc.perform(get("/api/notes")).andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].title").exists());

        mvc.perform(delete("/api/notes/" + id)).andExpect(status().isNoContent());
        mvc.perform(get("/api/notes/" + id)).andExpect(status().isNotFound());
    }

    @Test
    void validationRejectsBlankTitle() throws Exception {
        mvc.perform(post("/api/notes").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("title: must not be blank"));
    }

    @Test
    void uploadWithoutBucketReturns503() throws Exception {
        String created = mvc.perform(post("/api/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"with file\"}"))
                .andReturn().getResponse().getContentAsString();
        String id = created.replaceAll(".*\"id\":(\\d+).*", "$1");

        mvc.perform(multipart("/api/notes/" + id + "/attachment")
                        .file(new MockMultipartFile("file", "a.txt", "text/plain", "hi".getBytes())))
                .andExpect(status().isServiceUnavailable());
    }

    @Test
    void webPageIsServed() throws Exception {
        mvc.perform(get("/")).andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl("index.html"));
        mvc.perform(get("/app.js")).andExpect(status().isOk());
    }

    @Test
    void healthAndInfo() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
        mvc.perform(get("/api/info")).andExpect(status().isOk())
                .andExpect(jsonPath("$.database").value(org.hamcrest.Matchers.startsWith("PostgreSQL")));
    }
}
