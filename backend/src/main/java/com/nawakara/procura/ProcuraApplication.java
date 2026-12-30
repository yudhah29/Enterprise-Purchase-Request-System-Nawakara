package com.nawakara.procura;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication(
    exclude =
        org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration
            .class)
public class ProcuraApplication {
  public static void main(String[] args) {
    SpringApplication.run(ProcuraApplication.class, args);
  }
}
