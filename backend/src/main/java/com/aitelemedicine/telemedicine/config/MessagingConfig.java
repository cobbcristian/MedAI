package com.aitelemedicine.telemedicine.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.support.ExecutorSubscribableChannel;

/**
 * Provides the messaging template required by existing chat services without
 * opening an unauthenticated STOMP broker.
 */
@Configuration
public class MessagingConfig {

    @Bean
    public SimpMessagingTemplate simpMessagingTemplate() {
        return new SimpMessagingTemplate(new ExecutorSubscribableChannel());
    }
}
