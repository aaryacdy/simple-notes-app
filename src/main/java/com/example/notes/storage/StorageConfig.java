package com.example.notes.storage;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

@Configuration
public class StorageConfig {

    private static final Logger log = LoggerFactory.getLogger(StorageConfig.class);

    /**
     * No access keys in code or config: the SDK's default credentials chain finds them.
     * On EC2 that is the instance profile (IAM role), on ECS the task role, locally ~/.aws.
     */
    @Bean(destroyMethod = "")
    FileStorage fileStorage(S3Properties props) {
        if (!props.enabled()) {
            log.info("S3_BUCKET not set: file uploads are disabled");
            return new DisabledFileStorage();
        }
        Region region = Region.of(props.region());
        log.info("S3 uploads enabled, bucket={} region={}", props.bucket(), region);
        return new S3FileStorage(
                S3Client.builder().region(region).build(),
                S3Presigner.builder().region(region).build(),
                props);
    }
}
