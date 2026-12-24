package com.hospital.signage.adapter.in.web;

import tools.jackson.databind.ObjectMapper;
import com.hospital.signage.application.port.in.AuthUseCase;
import com.hospital.signage.application.service.UserAuthorityService;
import com.hospital.signage.application.service.UserCacheService;

import com.hospital.signage.domain.model.User;
import com.hospital.signage.infrastructure.security.JwtAuthenticationFilter;
import com.hospital.signage.infrastructure.security.JwtTokenProvider;
import com.hospital.signage.infrastructure.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AuthController.class)
@Import({ SecurityConfig.class, JwtAuthenticationFilter.class })
public class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AuthUseCase authUseCase;

    @MockitoBean
    private UserCacheService userCacheService;

    @MockitoBean
    private UserAuthorityService userAuthorityService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    public void testLoginSuccess() throws Exception {
        User user = new User();
        user.setId(1L);
        user.setUsername("admin");
        user.setFullName("System Admin");
        user.setRoleId(1L);
        user.setIsActive(true);

        AuthUseCase.LoginResult mockResult = new AuthUseCase.LoginResult("mock-jwt-token", "mock-refresh-token", user);
        when(authUseCase.login(any(AuthUseCase.LoginCommand.class))).thenReturn(mockResult);

        AuthController.LoginRequest request = new AuthController.LoginRequest("admin", "password", null);

        mockMvc.perform(post("/api/auth/login")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").value("mock-jwt-token"))
                .andExpect(jsonPath("$.refreshToken").value("mock-refresh-token"))
                .andExpect(jsonPath("$.user.username").value("admin"))
                .andExpect(jsonPath("$.user.fullName").value("System Admin"))
                .andExpect(jsonPath("$.user.password").doesNotExist());
    }
}
