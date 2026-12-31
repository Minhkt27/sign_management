package com.hospital.signage.infrastructure.storage;

import com.hospital.signage.application.port.out.FileStoragePort;
import io.minio.*;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.util.Map;

@Slf4j
@Component
public class MinioStorageAdapter implements FileStoragePort {

    private final MinioClient minioClient;
    private final String bucketName;
    private final String publicUrl;

    public MinioStorageAdapter(
            MinioClient minioClient,
            @Value("${minio.bucket}") String bucketName,
            @Value("${minio.public-url}") String publicUrl) {
        this.minioClient = minioClient;
        this.bucketName = bucketName;
        this.publicUrl = publicUrl;
    }

    @PostConstruct
    public void initBucket() {
        try {
            boolean exists = minioClient.bucketExists(
                    BucketExistsArgs.builder().bucket(bucketName).build());
            if (!exists) {
                minioClient.makeBucket(MakeBucketArgs.builder().bucket(bucketName).build());
                String policy = """
                        {
                          "Version": "2012-10-17",
                          "Statement": [{
                            "Effect": "Allow",
                            "Principal": {"AWS": ["*"]},
                            "Action": ["s3:GetObject"],
                            "Resource": ["arn:aws:s3:::%s/*"]
                          }]
                        }
                        """.formatted(bucketName);
                minioClient.setBucketPolicy(
                        SetBucketPolicyArgs.builder().bucket(bucketName).config(policy).build());
                log.info("MinIO bucket '{}' created with public-read policy", bucketName);
            }
        } catch (Exception e) {
            log.warn("MinIO initialization skipped: {}", e.getMessage());
        }
    }

    @Override
    public String store(String filename, InputStream content, long size, String contentType) {
        try {
            minioClient.putObject(PutObjectArgs.builder()
                    .bucket(bucketName)
                    .object(filename)
                    .stream(content, size, -1)
                    .contentType(contentType)
                    .headers(Map.of("Cache-Control", "public, max-age=31536000, immutable"))
                    .build());
            return publicUrl + "/" + filename;
        } catch (Exception e) {
            throw new RuntimeException("File upload failed: " + e.getMessage(), e);
        }
    }

    @Override
    public byte[] download(String objectName) throws java.io.IOException {
        try (GetObjectResponse response = minioClient.getObject(GetObjectArgs.builder()
                .bucket(bucketName)
                .object(objectName)
                .build())) {
            return response.readAllBytes();
        } catch (java.io.IOException e) {
            throw e;
        } catch (Exception e) {
            throw new java.io.IOException(
                    "Could not download object '" + objectName + "' from MinIO: " + e.getMessage(), e);
        }
    }

    @Override
    public void delete(String objectName) {
        try {
            minioClient.removeObject(RemoveObjectArgs.builder()
                    .bucket(bucketName)
                    .object(objectName)
                    .build());
        } catch (Exception e) {
            log.warn("Failed to delete object '{}' from MinIO: {}", objectName, e.getMessage());
        }
    }
}
